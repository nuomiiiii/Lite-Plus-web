import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import type { CSSProperties } from "react"

const COLUMN_MAX = 720

export type TableColumnWidths = Record<string, number>

export function clampTableColumnWidth(value: number, min: number, max = COLUMN_MAX): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function readTableColumnWidths(
  storageKey: string,
  keys: string[],
  mins: TableColumnWidths,
): TableColumnWidths | null {
  if (!storageKey) return null
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    const columns: TableColumnWidths = {}
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) return null
      const value = record[key]
      if (typeof value !== "number" || !Number.isFinite(value)) return null
      columns[key] = clampTableColumnWidth(value, mins[key] ?? 64)
    }
    return columns
  } catch {
    return null
  }
}

export function writeTableColumnWidths(storageKey: string, widths: TableColumnWidths) {
  if (!storageKey) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(widths))
  } catch {
    /* ignore quota or private-mode failures */
  }
}

export function clearTableColumnWidths(storageKey: string) {
  if (!storageKey) return
  try {
    localStorage.removeItem(storageKey)
  } catch {
    /* ignore private-mode failures */
  }
}

export function tableColumnStyle(width: number | undefined): CSSProperties | undefined {
  if (!width) return undefined
  return { width, minWidth: width, maxWidth: width }
}

export function sameTableColumnWidths(keys: string[], left: TableColumnWidths | null, right: TableColumnWidths) {
  if (!left) return false
  return keys.every((key) => left[key] === right[key])
}

export function fitTableColumnWidths(
  keys: string[],
  widths: TableColumnWidths,
  containerWidth: number,
  mins: TableColumnWidths,
): TableColumnWidths {
  const available = Math.round(containerWidth)
  if (available <= 0) return widths
  const minSum = keys.reduce((sum, key) => sum + (mins[key] ?? 64), 0)
  const target = Math.max(available, minSum)
  const current = keys.reduce((sum, key) => sum + (widths[key] ?? 0), 0)
  if (current <= 0) return widths
  const alreadyAtFloor = keys.every((key) => (widths[key] ?? 0) >= (mins[key] ?? 64))
  if (current === target && alreadyAtFloor) return widths
  const scale = target / current
  const next: TableColumnWidths = { ...widths }
  let used = 0
  keys.forEach((key, index) => {
    const min = mins[key] ?? 64
    if (index === keys.length - 1) {
      next[key] = Math.max(min, Math.min(COLUMN_MAX, target - used))
      return
    }
    next[key] = Math.max(min, Math.min(COLUMN_MAX, Math.round((widths[key] ?? min) * scale)))
    used += next[key]
  })
  const unchanged = keys.every((key) => next[key] === widths[key])
  return unchanged ? widths : next
}

export function defaultTableColumnWidths(
  keys: string[],
  preferred: TableColumnWidths,
  mins: TableColumnWidths,
  containerWidth: number,
): TableColumnWidths {
  const available = Math.max(0, Math.round(containerWidth))
  const minSum = keys.reduce((sum, key) => sum + (mins[key] ?? 64), 0)
  const rest = Math.max(available, minSum)
  const preferredSum = keys.reduce((sum, key) => sum + (preferred[key] ?? 64), 0)
  const scale = preferredSum > 0 ? rest / preferredSum : 1
  const next: TableColumnWidths = {}
  let used = 0
  keys.forEach((key, index) => {
    const min = mins[key] ?? 64
    if (index === keys.length - 1) {
      next[key] = Math.max(min, rest - used)
      return
    }
    next[key] = Math.max(min, Math.min(COLUMN_MAX, Math.round((preferred[key] ?? 64) * scale)))
    used += next[key]
  })
  return next
}

function tableWrapWidth(root: HTMLElement | null) {
  return root?.clientWidth ?? 0
}

export function useResizableTableColumns({
  storageKey,
  keys,
  mins,
  preferred,
  enabled = true,
  leadingFixedWidth = 0,
  allowOverflow = false,
}: {
  storageKey: string
  keys: string[]
  mins: TableColumnWidths
  preferred: TableColumnWidths
  enabled?: boolean
  leadingFixedWidth?: number
  allowOverflow?: boolean
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const resizeLock = useRef(false)
  const cleanupResizeRef = useRef<(() => void) | null>(null)
  const keysJson = JSON.stringify(keys)
  const minsJson = JSON.stringify(keys.map((key) => mins[key] ?? 64))
  const preferredJson = JSON.stringify(keys.map((key) => preferred[key] ?? 64))
  const stableKeys = useMemo(() => JSON.parse(keysJson) as string[], [keysJson])
  const stableMins = useMemo(() => {
    const vals = JSON.parse(minsJson) as number[]
    const next: TableColumnWidths = {}
    stableKeys.forEach((key, index) => {
      next[key] = vals[index] ?? 64
    })
    return next
  }, [stableKeys, minsJson])
  const stablePreferred = useMemo(() => {
    const vals = JSON.parse(preferredJson) as number[]
    const next: TableColumnWidths = {}
    stableKeys.forEach((key, index) => {
      next[key] = vals[index] ?? 64
    })
    return next
  }, [stableKeys, preferredJson])
  const [custom, setCustom] = useState<TableColumnWidths | null>(() =>
    readTableColumnWidths(storageKey, stableKeys, stableMins),
  )
  const customRef = useRef<TableColumnWidths | null>(custom)
  const [defaults, setDefaults] = useState<TableColumnWidths | null>(null)
  const layoutMode = custom ? "custom" : "default"
  const activeWidths = custom ?? defaults

  useEffect(() => {
    customRef.current = custom
  }, [custom])

  useEffect(() => {
    setCustom(readTableColumnWidths(storageKey, stableKeys, stableMins))
    setDefaults(null)
  }, [storageKey, stableKeys, stableMins])

  useEffect(() => {
    if (!enabled) {
      cleanupResizeRef.current?.()
    }
    return () => {
      cleanupResizeRef.current?.()
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled || !storageKey) return
    const root = wrapRef.current
    if (!root) return
    const fit = () => {
      if (resizeLock.current) return
      const width = Math.max(0, tableWrapWidth(root) - leadingFixedWidth)
      if (width < 1) return
      if (layoutMode === "custom") {
        setCustom((current) => {
          if (!current) return current
          const curSum = stableKeys.reduce((sum, key) => sum + (current[key] ?? 0), 0)
          if (allowOverflow && curSum >= width) return current
          return fitTableColumnWidths(stableKeys, current, width, stableMins)
        })
        return
      }
      const next = defaultTableColumnWidths(stableKeys, stablePreferred, stableMins, width)
      setDefaults((current) => (sameTableColumnWidths(stableKeys, current, next) ? current : next))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(root)
    return () => observer.disconnect()
  }, [allowOverflow, enabled, layoutMode, leadingFixedWidth, storageKey, stableKeys, stableMins, stablePreferred])

  const startResize = useCallback(
    (column: string, event: ReactPointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return
      cleanupResizeRef.current?.()
      const index = stableKeys.indexOf(column)
      const partner = stableKeys[index + 1]
      if (!partner) return
      event.preventDefault()
      event.stopPropagation()
      const row = event.currentTarget.closest("tr")
      const cells = row ? [...row.querySelectorAll("th")] : []
      const leadingOffset = leadingFixedWidth > 0 && cells.length === stableKeys.length + 1 ? 1 : 0
      if (cells.length - leadingOffset !== stableKeys.length) return
      const measured: TableColumnWidths = {}
      stableKeys.forEach((key, cellIndex) => {
        measured[key] = Math.round(cells[cellIndex + leadingOffset].getBoundingClientRect().width)
      })
      const container = Math.max(0, tableWrapWidth(wrapRef.current) - leadingFixedWidth)
      const measuredSum = stableKeys.reduce((sum, key) => sum + (measured[key] ?? 0), 0)
      const baseline =
        container > 0 && (!allowOverflow || measuredSum < container)
          ? fitTableColumnWidths(stableKeys, measured, container, stableMins)
          : measured
      const prevCustom = customRef.current
      const origin = baseline[column]
      const startX = event.clientX
      const handle = event.currentTarget
      const rightKeys = stableKeys.slice(index + 1)
      try {
        handle.setPointerCapture(event.pointerId)
      } catch {
        /* The pointer is only capturable during a real drag. */
      }
      resizeLock.current = true
      handle.classList.add("is-active")
      document.body.classList.add("admin-node-col-resizing")
      const widthsAt = (clientX: number) => {
        const limits = stableMins
        const desired = Math.max(limits[column] ?? 64, clampTableColumnWidth(origin + clientX - startX, limits[column] ?? 64))
        const delta = desired - origin
        const next = { ...baseline }
        if (delta > 0) {
          let remain = delta
          for (const key of rightKeys) {
            const spare = Math.max(0, baseline[key] - (limits[key] ?? 64))
            const take = Math.min(spare, remain)
            next[key] = baseline[key] - take
            remain -= take
          }
          next[column] = allowOverflow ? desired : origin + (delta - remain)
        } else {
          const maxShrinkByMin = Math.max(0, origin - (limits[column] ?? 64))
          const maxShrinkByPartner = allowOverflow ? maxShrinkByMin : Math.max(0, COLUMN_MAX - baseline[partner])
          const shrink = Math.min(-delta, maxShrinkByMin, maxShrinkByPartner)
          next[column] = origin - shrink
          next[partner] = clampTableColumnWidth(baseline[partner] + shrink, limits[partner] ?? 64)
        }
        return next
      }
      const teardown = () => {
        resizeLock.current = false
        handle.classList.remove("is-active")
        document.body.classList.remove("admin-node-col-resizing")
        try {
          if (handle.hasPointerCapture?.(event.pointerId)) {
            handle.releasePointerCapture(event.pointerId)
          }
        } catch {
          /* Ignore pointer release errors if handle detached or already released. */
        }
        handle.removeEventListener("pointermove", move)
        handle.removeEventListener("pointerup", end)
        handle.removeEventListener("pointercancel", cancel)
        if (cleanupResizeRef.current === cancel) {
          cleanupResizeRef.current = null
        }
      }
      const move = (ev: PointerEvent) => setCustom(widthsAt(ev.clientX))
      const cancel = () => {
        teardown()
        setCustom(prevCustom)
      }
      const end = (ev: PointerEvent) => {
        teardown()
        const root = wrapRef.current
        const avail = root ? Math.max(0, tableWrapWidth(root) - leadingFixedWidth) : 0
        const next = widthsAt(ev.clientX)
        const nextSum = stableKeys.reduce((sum, key) => sum + (next[key] ?? 0), 0)
        const fitted = avail > 0 && (!allowOverflow || nextSum < avail)
          ? fitTableColumnWidths(stableKeys, next, avail, stableMins)
          : next
        setCustom(fitted)
        writeTableColumnWidths(storageKey, fitted)
      }
      cleanupResizeRef.current = cancel
      handle.addEventListener("pointermove", move)
      handle.addEventListener("pointerup", end)
      handle.addEventListener("pointercancel", cancel)
    },
    [allowOverflow, enabled, leadingFixedWidth, stableKeys, stableMins, storageKey],
  )

  const reset = useCallback(() => {
    clearTableColumnWidths(storageKey)
    setCustom(null)
  }, [storageKey])

  return { wrapRef, activeWidths, startResize, reset }
}
