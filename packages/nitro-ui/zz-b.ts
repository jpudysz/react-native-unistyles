import { parseAst } from 'rolldown/parseAst'
import { transformModule } from './src/bundler/transform'
const OPTIONS = { rootModule: '/r.ts', compiledModule: '/c.ts', inline: true }
const I = `import { View, Text, Image } from 'unistyles'\n`
for (const code of [
  `import { useUnistylesCompiledScope, frameFor } from 'unistyles/compiled'\n${I}const A = () => <View />`,
  `${I}const A = ({ items }) => <View>{items.map(renderItem)}</View>`,
  `${I}const A = (props) => <View {...props}><View /></View>`,
]) {
  try { console.log(transformModule(code, parseAst(code, { lang: 'tsx' }) as any, OPTIONS)?.toString()) } catch (e) { console.log('THROW', e) }
  console.log('---')
}
