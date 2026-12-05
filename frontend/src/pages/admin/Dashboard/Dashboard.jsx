import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCategories, getProducts } from '../../../services/ProductServices';
import api from '../../../services/api';
import { downloadCsv } from '../../../utils/csvExport';
import './Dashboard.css';

const currentYear = new Date().getFullYear();

function asList(responseData) {
    return Array.isArray(responseData) ? responseData : responseData?.results || [];
}

function formatCurrency(amount) {
    return `₹${Number(amount || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    })}`;
}

function formatCompact(number) {
    const val = Number(number || 0);
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`;
    return `₹${val.toFixed(0)}`;
}

function AdminDashboard() {
    const [statistics, setStatistics] = useState({ products: '—', activeListings: '—', categories: '—' });
    const [analytics, setAnalytics] = useState({
        summary: {
            today: { revenue: 0, orders: 0, items: 0 },
            month: { revenue: 0, orders: 0, items: 0 },
            year: { revenue: 0, orders: 0, items: 0 },
            total: { revenue: 0, orders: 0, items: 0 },
        },
        data: [],
        period: 'month',
    });
    const [period, setPeriod] = useState('month'); // 'day', 'month', 'year'
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [dayRange, setDayRange] = useState(14);
    const [chartType, setChartType] = useState('area'); // 'area', 'bar'
    const [salesLoading, setSalesLoading] = useState(true);
    const [salesError, setSalesError] = useState('');

    async function loadSalesAnalytics(targetPeriod, targetYear, targetDays) {
        setSalesLoading(true);
        setSalesError('');
        try {
            const params = { period: targetPeriod };
            if (targetPeriod === 'month') {
                params.year = targetYear;
            } else if (targetPeriod === 'day') {
                params.days = targetDays;
            }
            const response = await api.get('orders/analytics/product-sales/', { params });
            setAnalytics(response.data);
        } catch {
            setSalesError('Unable to load sales data. Please try again.');
        } finally {
            setSalesLoading(false);
        }
    }

    useEffect(() => {
        async function loadDashboardStatistics() {
            try {
                const [productsResponse, categoriesResponse] = await Promise.all([
                    getProducts({ admin_view: 'true' }),
                    getCategories({ admin_view: 'true' }),
                ]);
                const products = asList(productsResponse);
                setStatistics({
                    products: products.length,
                    activeListings: products.filter((product) => product.status === 'active').length,
                    categories: asList(categoriesResponse).length,
                });
            } catch {
                setStatistics({ products: '–', activeListings: '–', categories: '–' });
            }
        }
        loadDashboardStatistics();
    }, []);

    useEffect(() => {
        loadSalesAnalytics(period, selectedYear, dayRange);
    }, [period, selectedYear, dayRange]);

    const summary = analytics.summary || {
        today: { revenue: 0, orders: 0, items: 0 },
        month: { revenue: 0, orders: 0, items: 0 },
        year: { revenue: 0, orders: 0, items: 0 },
        total: { revenue: 0, orders: 0, items: 0 },
    };

    const chartPoints = analytics.data || analytics.months || [];
    const periodRevenue = chartPoints.reduce((acc, curr) => acc + Number(curr.revenue || 0), 0);
    const periodOrders = chartPoints.reduce((acc, curr) => acc + Number(curr.orders || 0), 0);
    const periodItems = chartPoints.reduce((acc, curr) => acc + Number(curr.items || 0), 0);
    const salesReportRows = [
        ...chartPoints.map((point) => ({
            recordType: 'Period',
            period: point.date
                || (point.year && point.month
                    ? `${point.year}-${String(point.month).padStart(2, '0')}`
                    : point.year || point.label),
            revenue: point.revenue,
            orders: point.orders,
            items: point.items,
        })),
        ...Object.entries(summary).map(([key, values]) => ({
            recordType: 'Summary',
            period: ({
                today: 'Today',
                month: 'This month',
                year: 'This year',
                total: 'All-time total',
            })[key] || key,
            revenue: values?.revenue,
            orders: values?.orders,
            items: values?.items,
        })),
    ];

    const periodLabel = useMemo(() => {
        if (period === 'day') return `Last ${dayRange} Days`;
        if (period === 'month') return `Year ${selectedYear} (Monthly)`;
        return 'Yearly Sales History';
    }, [period, dayRange, selectedYear]);

    return (
        <div className="admin-page">
            <div className="admin-page-heading">
                <div>
                    <h2>Welcome back</h2>
                    <p>Track live sales revenue, store orders, and inventory metrics.</p>
                </div>
                <Link className="admin-primary-button" to="/admin/inventory">
                    Manage products
                </Link>
            </div>

            <div className="admin-stat-grid">
                <StatisticCard label="Products" value={statistics.products} link="/admin/inventory" action="Open inventory" />
                <StatisticCard label="Active listings" value={statistics.activeListings} link="/admin/inventory" action="Review listings" />
                <StatisticCard label="Categories" value={statistics.categories} link="/admin/categories" action="Manage categories" />
            </div>

            {/* Total Sales Overview & Modern Graph Section */}
            <section className="admin-card admin-sales-card">
                <div className="admin-card-heading">
                    <div>
                        <h2>Total sales overview</h2>
                        <p>Real-time revenue metrics across daily, monthly, and yearly intervals.</p>
                    </div>
                    <div className="admin-sales-summary">
                        <strong>{formatCurrency(periodRevenue)}</strong>
                        <span>{periodOrders} orders • {periodItems} items ({periodLabel})</span>
                    </div>
                </div>

                {/* Day, Month, Year & Total KPI Cards */}
                <div className="admin-sales-kpis" role="region" aria-label="Sales summary KPIs">
                    <div
                        className={`sales-kpi-card ${period === 'day' ? 'is-active-period' : ''}`}
                        onClick={() => setPeriod('day')}
                        title="Click to view daily graph"
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setPeriod('day')}
                    >
                        <div className="sales-kpi-header">
                            <span>Today's Sales</span>
                            <span className="sales-kpi-badge">Day</span>
                        </div>
                        <strong>{formatCurrency(summary.today?.revenue)}</strong>
                        <small>{summary.today?.orders || 0} orders • {summary.today?.items || 0} items</small>
                    </div>

                    <div
                        className={`sales-kpi-card ${period === 'month' ? 'is-active-period' : ''}`}
                        onClick={() => setPeriod('month')}
                        title="Click to view monthly graph"
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setPeriod('month')}
                    >
                        <div className="sales-kpi-header">
                            <span>This Month</span>
                            <span className="sales-kpi-badge">Month</span>
                        </div>
                        <strong>{formatCurrency(summary.month?.revenue)}</strong>
                        <small>{summary.month?.orders || 0} orders • {summary.month?.items || 0} items</small>
                    </div>

                    <div
                        className={`sales-kpi-card ${period === 'year' ? 'is-active-period' : ''}`}
                        onClick={() => setPeriod('year')}
                        title="Click to view yearly graph"
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setPeriod('year')}
                    >
                        <div className="sales-kpi-header">
                            <span>This Year</span>
                            <span className="sales-kpi-badge">Year</span>
                        </div>
                        <strong>{formatCurrency(summary.year?.revenue)}</strong>
                        <small>{summary.year?.orders || 0} orders • {summary.year?.items || 0} items</small>
                    </div>

                    <div className="sales-kpi-card sales-kpi-total">
                        <div className="sales-kpi-header">
                            <span>All-Time Total</span>
                            <span className="sales-kpi-badge total-badge">All</span>
                        </div>
                        <strong>{formatCurrency(summary.total?.revenue)}</strong>
                        <small>{summary.total?.orders || 0} completed orders</small>
                    </div>
                </div>

                {/* Graph Controls Toolbar */}
                <div className="admin-sales-controls">
                    <div className="admin-period-toggles" role="tablist" aria-label="Sales timeline view">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={period === 'day'}
                            className={`admin-period-btn ${period === 'day' ? 'active' : ''}`}
                            onClick={() => setPeriod('day')}
                        >
                            Daily (Day)
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={period === 'month'}
                            className={`admin-period-btn ${period === 'month' ? 'active' : ''}`}
                            onClick={() => setPeriod('month')}
                        >
                            Monthly (Month)
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={period === 'year'}
                            className={`admin-period-btn ${period === 'year' ? 'active' : ''}`}
                            onClick={() => setPeriod('year')}
                        >
                            Yearly (Year)
                        </button>
                    </div>

                    {period === 'day' && (
                        <div className="admin-filter-group">
                            <label htmlFor="day-range-select">Range:</label>
                            <select
                                id="day-range-select"
                                value={dayRange}
                                onChange={(e) => setDayRange(Number(e.target.value))}
                            >
                                <option value={7}>Last 7 days</option>
                                <option value={14}>Last 14 days</option>
                                <option value={30}>Last 30 days</option>
                            </select>
                        </div>
                    )}

                    {period === 'month' && (
                        <div className="admin-filter-group">
                            <label htmlFor="sales-year-select">Year:</label>
                            <select
                                id="sales-year-select"
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                            >
                                {Array.from({ length: 21 }, (_, index) => currentYear - index).map((yr) => (
                                    <option key={yr} value={yr}>{yr}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="admin-chart-type-toggle">
                        <button
                            type="button"
                            className={`chart-type-btn ${chartType === 'area' ? 'active' : ''}`}
                            onClick={() => setChartType('area')}
                            title="Modern area & curve graph"
                        >
                            Area Line
                        </button>
                        <button
                            type="button"
                            className={`chart-type-btn ${chartType === 'bar' ? 'active' : ''}`}
                            onClick={() => setChartType('bar')}
                            title="Modern bar graph"
                        >
                            Bars
                        </button>
                    </div>
                    <button
                        type="button"
                        className="admin-secondary-button"
                        disabled={salesLoading || Boolean(salesError)}
                        onClick={() => downloadCsv('sales-report', salesReportRows, [
                            { header: 'Record type', value: (row) => row.recordType },
                            { header: 'Period', value: (row) => row.period },
                            { header: 'Revenue (INR)', value: (row) => row.revenue },
                            { header: 'Orders', value: (row) => row.orders },
                            { header: 'Items', value: (row) => row.items },
                        ])}
                    >
                        Download CSV
                    </button>
                </div>

                {salesError && <p className="admin-error" role="alert">{salesError}</p>}
                {salesLoading && <p className="admin-helper-text" role="status">Loading {period} sales data…</p>}

                {!salesLoading && (
                    <ModernSalesChart
                        data={chartPoints}
                        chartType={chartType}
                        period={period}
                    />
                )}
            </section>

            <section className="admin-card">
                <h2>Quick actions</h2>
                <div className="admin-action-grid">
                    <QuickAction to="/admin/inventory">Add or edit products</QuickAction>
                    <QuickAction to="/admin/categories">Update categories</QuickAction>
                    <QuickAction to="/admin/orders">Review orders</QuickAction>
                    <QuickAction to="/admin/customers">View customers</QuickAction>
                    <QuickAction to="/admin/reviews">Manage reviews</QuickAction>
                </div>
            </section>
        </div>
    );
}

function ModernSalesChart({ data, chartType, period }) {
    const [hoveredIndex, setHoveredIndex] = useState(null);

    if (!data || data.length === 0) {
        return (
            <div className="modern-chart-empty">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 15h18" />
                    <path d="M9 15v6" />
                    <path d="M15 15v6" />
                </svg>
                <h3>No sales recorded</h3>
                <p>Completed sales will appear on the graph once orders are placed.</p>
            </div>
        );
    }

    const svgWidth = 840;
    const svgHeight = 290;
    const paddingLeft = 70;
    const paddingRight = 30;
    const paddingTop = 25;
    const paddingBottom = 45;

    const chartWidth = svgWidth - paddingLeft - paddingRight;
    const chartHeight = svgHeight - paddingTop - paddingBottom;

    const revenues = data.map((d) => Number(d.revenue || 0));
    const rawMax = Math.max(...revenues, 100);

    // Round max value up nicely for clean grid tick increments
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const roundedMax = Math.ceil(rawMax / magnitude) * magnitude || 1000;

    const gridTicks = [1, 0.75, 0.5, 0.25, 0];

    const points = data.map((d, index) => {
        const x = paddingLeft + (index * chartWidth) / (data.length - 1 || 1);
        const y = paddingTop + chartHeight - (Number(d.revenue || 0) / roundedMax) * chartHeight;
        return {
            x,
            y,
            data: d,
            index,
        };
    });

    // Generate smooth cubic bezier curve path through points
    let linePath = '';
    if (points.length === 1) {
        linePath = `M ${points[0].x} ${points[0].y}`;
    } else if (points.length > 1) {
        linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
        for (let i = 0; i < points.length - 1; i++) {
            const p0 = points[i];
            const p1 = points[i + 1];
            const cp1x = p0.x + (p1.x - p0.x) / 2;
            const cp1y = p0.y;
            const cp2x = p0.x + (p1.x - p0.x) / 2;
            const cp2y = p1.y;
            linePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
        }
    }

    const bottomY = paddingTop + chartHeight;
    const areaPath = points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${bottomY} L ${points[0].x.toFixed(1)} ${bottomY} Z`
        : '';

    // Calculate dynamic bar widths for bar view
    const barStep = chartWidth / data.length;
    const barWidth = Math.min(Math.max(barStep * 0.55, 12), 48);

    const activePoint = hoveredIndex !== null ? points[hoveredIndex] : points[points.length - 1];

    // Determine label skip interval for dense datasets (e.g. 30 days)
    const skipInterval = data.length > 16 ? Math.ceil(data.length / 10) : 1;

    return (
        <div className="modern-chart-box">
            {activePoint && (
                <div className="modern-chart-hover-banner">
                    <span className="banner-date">{activePoint.data.label}</span>
                    <span className="banner-rev">{formatCurrency(activePoint.data.revenue)}</span>
                    <span className="banner-meta">
                        {activePoint.data.orders || 0} {activePoint.data.orders === 1 ? 'order' : 'orders'} • {activePoint.data.items || 0} items sold
                    </span>
                </div>
            )}

            <div className="modern-chart-svg-wrap">
                <svg
                    className="modern-chart-svg"
                    viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                    preserveAspectRatio="xMidYMid meet"
                    onMouseLeave={() => setHoveredIndex(null)}
                >
                    <defs>
                        {/* Area Fill Gradient */}
                        <linearGradient id="modernAreaGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#5b3fd3" stopOpacity="0.38" />
                            <stop offset="60%" stopColor="#8b70f1" stopOpacity="0.10" />
                            <stop offset="100%" stopColor="#8b70f1" stopOpacity="0.0" />
                        </linearGradient>

                        {/* Bar Gradient */}
                        <linearGradient id="modernBarGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#6941c6" />
                            <stop offset="100%" stopColor="#8b70f1" />
                        </linearGradient>

                        {/* Hovered Bar Gradient */}
                        <linearGradient id="modernBarHoverGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#53389e" />
                            <stop offset="100%" stopColor="#7a5af8" />
                        </linearGradient>
                    </defs>

                    {/* Horizontal Dotted Gridlines & Y-Axis Labels */}
                    {gridTicks.map((tickFraction) => {
                        const yPos = paddingTop + chartHeight - tickFraction * chartHeight;
                        const tickValue = roundedMax * tickFraction;
                        return (
                            <g key={tickFraction}>
                                <line
                                    x1={paddingLeft}
                                    y1={yPos}
                                    x2={svgWidth - paddingRight}
                                    y2={yPos}
                                    className="chart-grid-line"
                                />
                                <text
                                    x={paddingLeft - 10}
                                    y={yPos + 4}
                                    textAnchor="end"
                                    className="chart-axis-text"
                                >
                                    {formatCompact(tickValue)}
                                </text>
                            </g>
                        );
                    })}

                    {/* X-Axis Baseline */}
                    <line
                        x1={paddingLeft}
                        y1={bottomY}
                        x2={svgWidth - paddingRight}
                        y2={bottomY}
                        stroke="#e2deeb"
                        strokeWidth="1.5"
                    />

                    {/* AREA & LINE CHART VIEW */}
                    {chartType === 'area' && (
                        <>
                            {areaPath && (
                                <path
                                    d={areaPath}
                                    fill="url(#modernAreaGradient)"
                                    className="chart-area-path"
                                />
                            )}
                            {linePath && (
                                <path
                                    d={linePath}
                                    fill="none"
                                    stroke="#5b3fd3"
                                    strokeWidth="3.2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    className="chart-line-path"
                                />
                            )}

                            {/* Data points */}
                            {points.map((p, idx) => {
                                const isHovered = hoveredIndex === idx;
                                return (
                                    <g key={`point-${idx}`}>
                                        <circle
                                            cx={p.x}
                                            cy={p.y}
                                            r={isHovered ? 6.5 : (data.length > 20 ? 3 : 4.5)}
                                            fill="#ffffff"
                                            stroke="#5b3fd3"
                                            strokeWidth={isHovered ? 3.5 : 2.5}
                                            className={`chart-point-circle ${isHovered ? 'is-hovered' : ''}`}
                                        />
                                    </g>
                                );
                            })}
                        </>
                    )}

                    {/* BAR CHART VIEW */}
                    {chartType === 'bar' && (
                        <g>
                            {data.map((d, idx) => {
                                const barHeight = Math.max((Number(d.revenue || 0) / roundedMax) * chartHeight, d.revenue ? 4 : 0);
                                const xCenter = paddingLeft + (idx + 0.5) * barStep;
                                const x = xCenter - barWidth / 2;
                                const y = bottomY - barHeight;
                                const isHovered = hoveredIndex === idx;

                                return (
                                    <g key={`bar-${idx}`}>
                                        <rect
                                            x={x}
                                            y={y}
                                            width={barWidth}
                                            height={barHeight}
                                            rx="6"
                                            ry="6"
                                            fill={isHovered ? 'url(#modernBarHoverGradient)' : 'url(#modernBarGradient)'}
                                            className={`chart-bar-rect ${isHovered ? 'is-hovered' : ''}`}
                                        />
                                    </g>
                                );
                            })}
                        </g>
                    )}

                    {/* Hover Guide Crosshair & Indicator */}
                    {hoveredIndex !== null && points[hoveredIndex] && (
                        <g pointerEvents="none">
                            <line
                                x1={points[hoveredIndex].x}
                                y1={paddingTop}
                                x2={points[hoveredIndex].x}
                                y2={bottomY}
                                className="chart-crosshair-line"
                            />
                            {chartType === 'area' && (
                                <circle
                                    cx={points[hoveredIndex].x}
                                    cy={points[hoveredIndex].y}
                                    r="11"
                                    fill="rgba(91, 63, 211, 0.22)"
                                />
                            )}
                        </g>
                    )}

                    {/* Transparent Interaction Hit-Boxes for Hover Tracking */}
                    {data.map((_, idx) => {
                        const colWidth = chartWidth / data.length;
                        const colX = paddingLeft + idx * colWidth;
                        return (
                            <rect
                                key={`hitbox-${idx}`}
                                x={colX}
                                y={paddingTop}
                                width={colWidth}
                                height={chartHeight + 10}
                                fill="transparent"
                                style={{ cursor: 'pointer' }}
                                onMouseEnter={() => setHoveredIndex(idx)}
                                onClick={() => setHoveredIndex(idx)}
                            />
                        );
                    })}

                    {/* X-Axis Date & Period Labels */}
                    <g className="chart-x-axis">
                        {data.map((d, idx) => {
                            if (idx % skipInterval !== 0 && idx !== data.length - 1) return null;
                            const x = chartType === 'bar'
                                ? paddingLeft + (idx + 0.5) * barStep
                                : points[idx].x;
                            return (
                                <text
                                    key={`label-${idx}`}
                                    x={x}
                                    y={bottomY + 22}
                                    textAnchor="middle"
                                >
                                    {d.label}
                                </text>
                            );
                        })}
                    </g>
                </svg>
            </div>
        </div>
    );
}

function StatisticCard({ label, value, link, action }) {
    return (
        <article className="admin-stat-card">
            <span>{label}</span>
            <strong>{value}</strong>
            <Link to={link}>{action}</Link>
        </article>
    );
}

function QuickAction({ to, children }) {
    return (
        <Link to={to}>
            {children}
            <b aria-hidden="true">→</b>
        </Link>
    );
}

export default AdminDashboard;
