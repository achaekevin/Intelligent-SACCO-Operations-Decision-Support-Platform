import { useMemo, useState } from 'react'
import { ChevronUp, ChevronDown, Search, Download, FileSpreadsheet, ChevronLeft, ChevronRight } from 'lucide-react'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { SkeletonTable } from '../loaders/Skeleton'
import EmptyState from '../common/EmptyState'
import Button from '../common/Button'
import { classNames } from '../../utils/format'

const DataTable = ({ columns, data, loading, title = 'records', pageSize = 8, exportable = true }) => {
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState(null)
  const [sortDir, setSortDir] = useState('asc')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    if (!search) return data
    const q = search.toLowerCase()
    return data.filter((row) => Object.values(row).some((v) => String(v).toLowerCase().includes(q)))
  }, [data, search])

  const sorted = useMemo(() => {
    if (!sortKey) return filtered
    return [...filtered].sort((a, b) => {
      const av = a[sortKey]
      const bv = b[sortKey]
      if (typeof av === 'number' && typeof bv === 'number') return sortDir === 'asc' ? av - bv : bv - av
      return sortDir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av))
    })
  }, [filtered, sortKey, sortDir])

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize)

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(sorted)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, title)
    XLSX.writeFile(wb, `${title}.xlsx`)
  }

  const exportPdf = () => {
    const doc = new jsPDF()
    autoTable(doc, {
      head: [columns.map((c) => c.label)],
      body: sorted.map((row) => columns.map((c) => (c.exportValue ? c.exportValue(row) : row[c.key]))),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [73, 51, 38] },
    })
    doc.save(`${title}.pdf`)
  }

  if (loading) return <SkeletonTable cols={columns.length} />

  return (
    <div className="bg-white dark:bg-ink-800 rounded-2xl shadow-card border border-[#E8E1D8] dark:border-ink-700 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-[#E8E1D8] dark:border-ink-700">
        <div className="flex items-center gap-2 bg-[#FAF7F1] border border-[#E8E1D8] dark:bg-ink-700/50 dark:border-ink-600 rounded-lg px-3 py-2 w-full sm:max-w-xs focus-within:border-[#79563F] focus-within:ring-2 focus-within:ring-[#D7BE9D]/40 dark:focus-within:ring-bronze-800 transition-colors">
          <Search size={16} className="text-[#5A524B] dark:text-ink-300 shrink-0" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder={`Search ${title}...`}
            aria-label={`Search ${title}`}
            className="bg-transparent text-sm font-medium outline-none w-full placeholder:text-[#5A524B] dark:placeholder:text-ink-300 text-[#1F1B18] dark:text-ink-100"
          />
        </div>
        {exportable && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button type="button" variant="outline" size="sm" icon={FileSpreadsheet} onClick={exportExcel}>
              Excel
            </Button>
            <Button type="button" variant="outline" size="sm" icon={Download} onClick={exportPdf}>
              PDF
            </Button>
          </div>
        )}
      </div>

      {sorted.length === 0 ? (
        <EmptyState title={`No ${title} found`} description="Try adjusting your search or filters." />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="bg-[#FAF7F1] dark:bg-ink-700/30 text-left">
                  {columns.map((col) => {
                    const isSorted = sortKey === col.key
                    return (
                      <th
                        key={col.key}
                        aria-sort={col.sortable !== false && isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                        className={classNames(
                          'px-4 py-3 font-bold text-[#4B433C] dark:text-ink-200 text-xs uppercase tracking-wide whitespace-nowrap',
                          col.align === 'right' && 'text-right'
                        )}
                      >
                        <button
                          type="button"
                          className={classNames(
                            'inline-flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#79563F]',
                            col.sortable !== false && 'hover:text-[#493326] dark:hover:text-[#D7BE9D]'
                          )}
                          onClick={() => col.sortable !== false && toggleSort(col.key)}
                        >
                          {col.label}
                          {isSorted && (sortDir === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                        </button>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {paged.map((row, i) => (
                  <tr key={row.id || i} className="border-t border-[#E8E1D8] dark:border-ink-700/60 hover:bg-[#FAF7F1]/70 dark:hover:bg-ink-700/30">
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={classNames(
                          'px-4 py-3 text-[14px] text-[#1F1B18] dark:text-ink-100 whitespace-nowrap',
                          col.align === 'right' && 'text-right'
                        )}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#E8E1D8] dark:border-ink-700">
            <p className="text-xs font-medium text-[#4B433C] dark:text-ink-200 tabular-nums">
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, sorted.length)} of {sorted.length}
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded-lg border border-[#E8E1D8] dark:border-ink-600 disabled:opacity-40 text-[#292521] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-xs font-semibold text-[#4B433C] dark:text-ink-200 px-2 tabular-nums">{page} / {totalPages}</span>
              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-1.5 rounded-lg border border-[#E8E1D8] dark:border-ink-600 disabled:opacity-40 text-[#292521] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default DataTable
