from datetime import date, timedelta

from django.db.models import Count, Sum
from django.db.models.functions import TruncDay, TruncMonth, TruncYear
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsStoreAdmin
from .models import Order, OrderItem


class ProductSalesAnalyticsView(APIView):
    """Return completed product sales analytics with day, month, and year breakdowns and summaries."""

    permission_classes = [IsStoreAdmin]

    def get(self, request):
        today = timezone.localdate() if timezone.is_aware(timezone.now()) else date.today()
        period = request.query_params.get('period', 'month').lower()
        requested_year = request.query_params.get('year')

        completed_orders = Order.objects.filter(
            status__in=['confirmed', 'shipped', 'out_for_delivery', 'delivered']
        )

        # 1. Summary Metrics: Day (Today), Month (Current Month), Year (Current Year), Total (All time)
        today_orders = completed_orders.filter(created_at__date=today)
        today_rev = float(today_orders.aggregate(r=Sum('total_amount'))['r'] or 0)
        today_count = today_orders.count()
        today_items = OrderItem.objects.filter(order__in=today_orders).count()

        month_orders = completed_orders.filter(created_at__year=today.year, created_at__month=today.month)
        month_rev = float(month_orders.aggregate(r=Sum('total_amount'))['r'] or 0)
        month_count = month_orders.count()
        month_items = OrderItem.objects.filter(order__in=month_orders).count()

        year_orders = completed_orders.filter(created_at__year=today.year)
        year_rev = float(year_orders.aggregate(r=Sum('total_amount'))['r'] or 0)
        year_count = year_orders.count()
        year_items = OrderItem.objects.filter(order__in=year_orders).count()

        total_rev = float(completed_orders.aggregate(r=Sum('total_amount'))['r'] or 0)
        total_count = completed_orders.count()
        total_items = OrderItem.objects.filter(order__in=completed_orders).count()

        summary = {
            'today': {'revenue': today_rev, 'orders': today_count, 'items': today_items},
            'month': {'revenue': month_rev, 'orders': month_count, 'items': month_items},
            'year': {'revenue': year_rev, 'orders': year_count, 'items': year_items},
            'total': {'revenue': total_rev, 'orders': total_count, 'items': total_items},
        }

        # 2. Time-series graph data
        if period == 'day':
            num_days = int(request.query_params.get('days', 14))
            start_date = today - timedelta(days=num_days - 1)
            days_range = [start_date + timedelta(days=i) for i in range(num_days)]

            orders_filtered = completed_orders.filter(created_at__date__gte=start_date, created_at__date__lte=today)
            order_totals = {
                entry['day']: entry
                for entry in orders_filtered.annotate(day=TruncDay('created_at')).values('day').annotate(
                    orders=Count('id'),
                    revenue=Sum('total_amount')
                )
            }
            items_totals = {
                entry['day']: entry['items']
                for entry in OrderItem.objects.filter(order__in=orders_filtered).annotate(
                    day=TruncDay('order__created_at')
                ).values('day').annotate(items=Count('id'))
            }

            data = []
            for d in days_range:
                matched_rev = 0
                matched_orders = 0
                matched_items = 0
                for day_key, val in order_totals.items():
                    k_date = day_key.date() if hasattr(day_key, 'date') else day_key
                    if k_date == d:
                        matched_rev = float(val.get('revenue') or 0)
                        matched_orders = val.get('orders', 0)
                        break
                for day_key, val in items_totals.items():
                    k_date = day_key.date() if hasattr(day_key, 'date') else day_key
                    if k_date == d:
                        matched_items = val
                        break

                data.append({
                    'label': d.strftime('%d %b'),
                    'date': d.isoformat(),
                    'revenue': matched_rev,
                    'orders': matched_orders,
                    'items': matched_items,
                })

            return Response({
                'summary': summary,
                'period': 'day',
                'days': num_days,
                'data': data,
                'months': data,
            })

        elif period == 'year':
            earliest_order = completed_orders.order_by('created_at').first()
            start_year = min(earliest_order.created_at.year if earliest_order else today.year, today.year - 4)
            years_range = list(range(start_year, today.year + 1))

            orders_filtered = completed_orders.filter(created_at__year__gte=start_year, created_at__year__lte=today.year)
            order_totals = {
                entry['year']: entry
                for entry in orders_filtered.annotate(year=TruncYear('created_at')).values('year').annotate(
                    orders=Count('id'),
                    revenue=Sum('total_amount')
                )
            }
            items_totals = {
                entry['year']: entry['items']
                for entry in OrderItem.objects.filter(order__in=orders_filtered).annotate(
                    year=TruncYear('order__created_at')
                ).values('year').annotate(items=Count('id'))
            }

            data = []
            for yr in years_range:
                matched_rev = 0
                matched_orders = 0
                matched_items = 0
                for yr_key, val in order_totals.items():
                    k_year = yr_key.year if hasattr(yr_key, 'year') else yr_key
                    if k_year == yr:
                        matched_rev = float(val.get('revenue') or 0)
                        matched_orders = val.get('orders', 0)
                        break
                for yr_key, val in items_totals.items():
                    k_year = yr_key.year if hasattr(yr_key, 'year') else yr_key
                    if k_year == yr:
                        matched_items = val
                        break

                data.append({
                    'label': str(yr),
                    'year': yr,
                    'revenue': matched_rev,
                    'orders': matched_orders,
                    'items': matched_items,
                })

            return Response({
                'summary': summary,
                'period': 'year',
                'data': data,
                'months': data,
            })

        else:  # default 'month'
            if requested_year:
                try:
                    year = int(requested_year)
                    months = [date(year, m, 1) for m in range(1, 13)]
                except (TypeError, ValueError):
                    return Response({'detail': 'Year must be a valid calendar year.'}, status=400)
            else:
                year = today.year
                months = [date(year, m, 1) for m in range(1, 13)]

            orders_filtered = completed_orders.filter(created_at__year=year)
            order_totals = {
                (entry['month'].date() if hasattr(entry['month'], 'date') else entry['month']): entry
                for entry in orders_filtered.annotate(month=TruncMonth('created_at')).values('month').annotate(
                    orders=Count('id'),
                    revenue=Sum('total_amount')
                )
            }
            sold_items = {
                (entry['month'].date() if hasattr(entry['month'], 'date') else entry['month']): entry['items']
                for entry in OrderItem.objects.filter(order__in=orders_filtered).annotate(
                    month=TruncMonth('order__created_at')
                ).values('month').annotate(items=Count('id'))
            }

            data = [
                {
                    'label': m.strftime('%b'),
                    'month': m.month,
                    'year': m.year,
                    'orders': order_totals.get(m, {}).get('orders', 0),
                    'items': sold_items.get(m, 0),
                    'revenue': float(order_totals.get(m, {}).get('revenue') or 0),
                }
                for m in months
            ]

            return Response({
                'summary': summary,
                'period': 'month',
                'year': year,
                'data': data,
                'months': data,
            })

