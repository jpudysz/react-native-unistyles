type Insets = { top: number; right: number; bottom: number; left: number }

// Under a native navigation bar the top inset includes the bar. In landscape the camera housing is on one side.
export const insetPadding = (insets: Insets, space: number) => ({
  paddingTop: insets.top + space,
  paddingBottom: insets.bottom + space,
  paddingLeft: insets.left + space,
  paddingRight: insets.right + space,
})

export const barShape = {
  height: 12,
  cornerRadius: 6,
}

export const formatSize = ({ width, height }: { width: number; height: number }) =>
  `${Math.round(width)} x ${Math.round(height)}`
