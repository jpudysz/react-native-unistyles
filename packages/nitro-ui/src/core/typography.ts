// The typography a Text takes as props as well as in its style. The bundler plugin reads it too, so this
// module imports nothing.
export const isTextProp = (key: string) =>
    key === 'color' ||
    key === 'fontSize' ||
    key === 'fontWeight' ||
    key === 'font' ||
    key === 'textAlign' ||
    key === 'lineHeight'
