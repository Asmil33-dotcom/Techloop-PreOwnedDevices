export function downloadCsv(filename, rows, columns) {
    const csvRows = [
        columns.map((column) => column.header),
        ...rows.map((row) => columns.map((column) => column.value(row))),
    ];
    const csv = csvRows
        .map((row) => row.map(escapeCsvValue).join(','))
        .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);

    link.href = url;
    link.download = `${filename}-${date}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function fetchAllPages(fetchPage, params = {}) {
    const rows = [];
    let page = 1;

    while (true) {
        const data = await fetchPage({ ...params, page, page_size: 100 });
        if (Array.isArray(data)) {
            return rows.concat(data);
        }

        const pageRows = Array.isArray(data?.results) ? data.results : [];
        rows.push(...pageRows);

        if (
            !data?.next
            || pageRows.length === 0
            || (Number.isFinite(Number(data.count)) && rows.length >= Number(data.count))
        ) {
            return rows;
        }
        page += 1;
    }
}

function escapeCsvValue(value) {
    const text = value == null
        ? ''
        : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
    const safeText = typeof value === 'string' && /^[\t\r ]*[=+\-@]/.test(value)
        ? `'${text}`
        : text;

    return `"${safeText.replace(/"/g, '""')}"`;
}
