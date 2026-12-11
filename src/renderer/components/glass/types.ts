export interface SegmentedItem {
  value: string
  label: string
  disabled?: boolean
}

export interface MenuItem {
  id?: string
  label?: string
  separator?: boolean
  disabled?: boolean
  danger?: boolean
}
