import type { ColorValue, ImageStyleProps, StyleProps, TextProps, ViewProps } from 'nitro-ui-renderer'

import type { ColorScheme, Insets, Size } from './core/state'
import type { UnistylesBreakpoints, UnistylesSettings, UnistylesThemes } from './global'

type Layout = NonNullable<ViewProps['layout']>

type Typography = Pick<TextProps, 'color' | 'fontSize' | 'fontWeight' | 'font' | 'textAlign' | 'lineHeight'>

/**
 * `strict` mode: every property NitroUI understands, under NitroUI's own name.
 * The types come from nitro-ui-renderer, so they follow the version you have installed.
 */
export type StrictStyle = Layout & StyleProps & Pick<ImageStyleProps, 'tintColor' | 'filter'> & Typography

type CompatTransform =
    | { translateX: number }
    | { translateY: number }
    | { scale: number }
    | { scaleX: number }
    | { scaleY: number }
    | { rotate: string | number }
    | { rotateZ: string | number }

type NumericWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900

/**
 * `compat` mode: the React Native names that have an equivalent in NitroUI, next to NitroUI's own.
 * Unistyles translates them, eg. `backgroundColor` to `background` and `borderRadius` to `cornerRadius`.
 */
export type CompatStyle = Omit<StrictStyle, 'fontWeight' | 'textAlign' | 'aspectRatio' | 'width' | 'height'> & {
    backgroundColor?: ColorValue
    borderRadius?: number
    borderTopLeftRadius?: number
    borderTopRightRadius?: number
    borderBottomLeftRadius?: number
    borderBottomRightRadius?: number
    borderTopStartRadius?: number
    borderTopEndRadius?: number
    borderBottomStartRadius?: number
    borderBottomEndRadius?: number
    borderCurve?: StrictStyle['cornerCurve']
    transform?: ReadonlyArray<CompatTransform>
    marginStart?: Layout['marginLeft']
    marginEnd?: Layout['marginRight']
    paddingStart?: Layout['paddingLeft']
    paddingEnd?: Layout['paddingRight']
    start?: Layout['left']
    end?: Layout['right']
    inset?: Layout['top']
    fontWeight?: StrictStyle['fontWeight'] | 'normal' | NumericWeight | `${NumericWeight}`
    textAlign?: StrictStyle['textAlign'] | 'left' | 'right' | 'auto'
    aspectRatio?: number | string
    width?: Layout['width'] | 'auto'
    height?: Layout['height'] | 'auto'
    // NitroUI has no `display: none`, so only the default value is accepted
    display?: 'flex'
}

export type UnistylesMode = UnistylesSettings extends { mode: infer Mode extends 'strict' | 'compat' } ? Mode : 'strict'

/** The style properties of the mode selected in `UnistylesSettings`. */
export type UnistylesStyle = UnistylesMode extends 'compat' ? CompatStyle : StrictStyle

type IsRegistered<Registry> = [keyof Registry] extends [never] ? false : true

// Until themes are registered in `UnistylesThemes`, any name and any theme are accepted.
export type AppThemeName = IsRegistered<UnistylesThemes> extends true ? keyof UnistylesThemes : string

export type AppTheme = IsRegistered<UnistylesThemes> extends true ? UnistylesThemes[keyof UnistylesThemes] : any

/** The theme registered under a name. */
export type ThemeOf<Name> = Name extends keyof UnistylesThemes ? UnistylesThemes[Name] : any

export type RegisteredThemes = IsRegistered<UnistylesThemes> extends true ? UnistylesThemes : Record<string, object>

export type RegisteredBreakpoints =
    IsRegistered<UnistylesBreakpoints> extends true ? UnistylesBreakpoints : Record<string, number>

export type AppBreakpoint = keyof UnistylesBreakpoints

// What the runtime reports as the current breakpoint: any name until breakpoints are registered.
export type CurrentBreakpoint = IsRegistered<UnistylesBreakpoints> extends true ? AppBreakpoint : string

type BreakpointsOrMediaQueries = AppBreakpoint | 'landscape' | 'portrait' | symbol

type WithBreakpoints<T> = T | { [Key in BreakpointsOrMediaQueries]?: T }

type ItemWithBreakpoints<Item> = Item extends object ? { [Key in keyof Item]: WithBreakpoints<Item[Key]> } : Item

// An array value (shadows, corners, a transform) can be readonly, and the properties of its items can
// have values per breakpoint: `boxShadow: [{ offsetY: { xs: 1, md: 4 }, ... }]`.
type WithNestedBreakpoints<T> = T extends ReadonlyArray<infer Item> ? ReadonlyArray<ItemWithBreakpoints<Item>> : T

// what one property takes in a StyleSheet, before per-breakpoint values
type StyleValue<Property extends keyof UnistylesStyle> = WithNestedBreakpoints<UnistylesStyle[Property]>

type StyleValues = {
    [Property in keyof UnistylesStyle]?: WithBreakpoints<StyleValue<Property>>
}

/** One style of a StyleSheet: properties, each optionally per breakpoint, plus variants. */
export type UnistylesValues = StyleValues & {
    variants?: {
        [variantName: string]: {
            [variant: string]: StyleValues
        }
    }
    compoundVariants?: Array<{ [variantName: string]: unknown; styles: StyleValues }>
}

export type UnistylesMiniRuntime = {
    readonly themeName: AppThemeName | undefined
    readonly hasAdaptiveThemes: boolean
    readonly colorScheme: ColorScheme
    readonly breakpoint: CurrentBreakpoint | undefined
    readonly screen: Size
    readonly isPortrait: boolean
    readonly isLandscape: boolean
    /** Insets of the screen the style is used on. `ime` is the part covered by the keyboard. */
    readonly insets: Insets & { readonly ime: number }
}

declare const unistyle: unique symbol

/** A style from `StyleSheet.create`. Pass it to the `style` prop of a Unistyles component. */
export type Unistyle = { readonly [unistyle]: true }

// What a StyleSheet is inferred against. It lets any property through on purpose: if inference failed on
// an unknown property, TypeScript would fall back to this type and stop reporting anything in a
// StyleSheet function. `ValidatedStyleSheet` below is what rejects the properties that are not supported.
type Unchecked<Style> = Style & { [property: string]: unknown }

// The second member takes a style that is passed by reference and typed with an interface or with
// `UnistylesValues`, which have no index signature.
type StyleDefinition =
    | (Unchecked<StyleValues> & {
          variants?: {
              [variantName: string]: {
                  [variant: string]: Unchecked<StyleValues>
              }
          }
          // The literal in this union is what keeps `tone: 'accent'` from widening to `string` inside a
          // StyleSheet function, so the option a compound variant asks for can be checked.
          compoundVariants?: ReadonlyArray<{
              [variantName: string]: 'default' | (string & {}) | boolean | undefined | Unchecked<StyleValues>
              styles?: Unchecked<StyleValues>
          }>
      })
    | UnistylesValues

export type StyleSheetDefinition = {
    [styleName: string]: StyleDefinition | ((...args: Array<any>) => StyleDefinition)
}

// Every style is checked key by key. It is what makes `backgroundColor` a type error in strict mode.

type KeysOfUnion<Union> = Union extends unknown ? keyof Union : never

// The objects a property takes as a value on its own: a gradient for `background`, nothing for most.
type ObjectValue<Property extends keyof UnistylesStyle> = Exclude<
    Extract<UnistylesStyle[Property], object>,
    string | ReadonlyArray<unknown>
>

type UnknownKey<Key> = Key extends string
    ? { readonly [Message in `"${Key}" is not a property of this value`]: never }
    : never

type ValueOfKey<Shape, Key> = Shape extends unknown ? (Key extends keyof Shape ? Shape[Key] : never) : never

// a gradient: every key has to be one a gradient has
type ValidatedObject<Value, Shape> = {
    [Key in keyof Value]: Key extends KeysOfUnion<Shape> ? ValueOfKey<Shape, Key> : UnknownKey<Key>
}

// An object that has none of the keys of a gradient is a set of per-breakpoint values. Every key is
// checked: a breakpoint that is not registered is an error, and so is an object without keys.
type ValidatedBreakpoints<Value, Property extends keyof StyleValues> = [keyof Value] extends [never]
    ? never
    : {
          [Key in keyof Value]: Key extends BreakpointsOrMediaQueries
              ? Value[Key] extends string | number | boolean | undefined
                  ? StyleValue<Property>
                  : Value[Key] extends ReadonlyArray<unknown>
                    ? // shadows, filters and transforms are checked item by item, as without a breakpoint
                      [ItemOf<StyleValue<Property>>] extends [never]
                        ? StyleValue<Property>
                        : ValidatedArray<Value[Key], Property>
                    : ValidatedObject<Value[Key], ObjectValue<Property>>
              : never
      }

type ItemOf<Values> = Values extends ReadonlyArray<infer Item> ? Item : never

// shadows, filters and transforms: every key of an item has to be one the item has
type ValidatedArray<Value, Property extends keyof StyleValues> = {
    [Index in keyof Value]: Value[Index] extends object
        ? ValidatedObject<Value[Index], Extract<ItemOf<StyleValue<Property>>, object>>
        : ItemOf<StyleValue<Property>>
}

type ValidatedValue<Value, Property extends keyof StyleValues> = Value extends string | number | boolean | undefined
    ? // a plain value, also a branded one like an imported font
      StyleValues[Property]
    : Value extends ReadonlyArray<unknown>
      ? [ItemOf<StyleValue<Property>>] extends [never]
          ? StyleValues[Property]
          : ValidatedArray<Value, Property>
      : Value extends object
        ? [Extract<keyof Value, KeysOfUnion<ObjectValue<Property>>>] extends [never]
            ? ValidatedBreakpoints<Value, Property>
            : ValidatedObject<Value, ObjectValue<Property>>
        : StyleValues[Property]

// Shown in the compiler error, where `never` would say nothing about which property is the problem.
// It is an object type on purpose: a string literal here would make TypeScript reject the whole style.
type Unsupported<Property> = Property extends string
    ? {
          readonly [
              Message in UnistylesMode extends 'compat'
                  ? `"${Property}" has no equivalent in NitroUI`
                  : `"${Property}" is not a NitroUI style property`
          ]: never
      }
    : never

type ValidatedFlat<Style> = {
    [Property in keyof Style]: Property extends keyof StyleValues
        ? ValidatedValue<Style[Property], Property>
        : Unsupported<Property>
}

type ValidatedVariants<Groups> = {
    [Group in keyof Groups]: { [Option in keyof Groups[Group]]: ValidatedFlat<Groups[Group][Option]> }
}

type UnknownVariant<Name> = Name extends string
    ? { readonly [Message in `"${Name}" is not a variant of this style`]: never }
    : never

// what a compound variant can ask for: an option of the variant, also `default`
type VariantChoice<Options> = Options extends object
    ? HasBooleanVariants<Options> extends true
        ? keyof Options | boolean
        : keyof Options
    : never

// Every key of a compound variant is a variant of the same style and names one of its options, except
// `styles`, which is required. A typo in any of them would make the compound variant silently never apply.
// A style that is not written in place (typed as `UnistylesValues`) was checked where it was declared.
type ValidatedCompoundVariants<Compound, Groups> = {
    [Index in keyof Compound]: string extends keyof Compound[Index]
        ? Compound[Index]
        : Compound[Index] extends object
          ? {
                [Condition in keyof Compound[Index]]: Condition extends 'styles'
                    ? ValidatedFlat<Compound[Index][Condition]>
                    : Condition extends keyof Groups
                      ? VariantChoice<Groups[Condition]>
                      : UnknownVariant<Condition>
            } & { styles: object }
          : Compound[Index]
}

type GroupsOf<Style> = Style extends { variants?: infer Groups } ? NonNullable<Groups> : {}

type ValidatedStyle<Style> = {
    [Property in keyof Style]: Property extends 'variants'
        ? ValidatedVariants<Style[Property]>
        : Property extends 'compoundVariants'
          ? ValidatedCompoundVariants<Style[Property], GroupsOf<Style>>
          : Property extends keyof StyleValues
            ? ValidatedValue<Style[Property], Property>
            : Unsupported<Property>
}

export type ValidatedStyleSheet<Definition> = {
    [Name in keyof Definition]: Definition[Name] extends (...args: infer Args) => infer Returned
        ? (...args: Args) => ValidatedStyle<Returned>
        : Definition[Name] extends object
          ? ValidatedStyle<Definition[Name]>
          : never
}

type ParsedStyles<Definition> = {
    readonly [Name in keyof Definition]: Definition[Name] extends (...args: infer Args) => unknown
        ? (...args: Args) => Unistyle
        : Unistyle
}

// Borrowed from react-native-unistyles (src/types/variants.ts)
type SafeReturnType<T> = T extends (...args: Array<any>) => infer Returned ? Returned : T

type HasBooleanVariants<T> = T extends Record<'true', any> ? true : T extends Record<'false', any> ? true : false

type VariantOptions<T> = T extends object
    ? HasBooleanVariants<T> extends true
        ? keyof Omit<T, 'default'> | boolean | undefined
        : keyof Omit<T, 'default'> | undefined
    : never

// the `variants` of every style of a StyleSheet, as a union
type GroupsOfSheet<Definition> =
    SafeReturnType<Definition[keyof Definition]> extends infer Style
        ? Style extends { variants: infer Groups }
            ? Groups
            : never
        : never

type OptionsOfGroup<Groups, Group> = Groups extends unknown
    ? Group extends keyof Groups
        ? VariantOptions<Groups[Group]>
        : never
    : never

// Two styles can have a variant of the same name with different options: any of them can be selected,
// each style applies the ones it knows.
type VariantsOfGroups<Groups> = [KeysOfUnion<Groups>] extends [never]
    ? // a StyleSheet without variants has nothing to select
      Record<string, never>
    : { [Group in KeysOfUnion<Groups>]?: OptionsOfGroup<Groups, Group> }

type VariantsOfSheet<Definition> = VariantsOfGroups<GroupsOfSheet<Definition>>

export type UnistylesStyleSheet<Definition> = ParsedStyles<Definition> & {
    /**
     * Selects variants for the styles of this StyleSheet.
     * @returns the styles with those variants, use them instead of the original ones
     */
    useVariants(variants: VariantsOfSheet<Definition>): ParsedStyles<Definition>
}

/** The variants of a StyleSheet, eg. to type the props of the component that uses it. */
export type UnistylesVariants<Sheet> = Sheet extends { useVariants(variants: infer Variants): unknown }
    ? Variants
    : never

type Falsy = false | null | undefined

/** What the `style` prop of a Unistyles component takes. Later styles win. */
export type StyleProp = Unistyle | UnistylesStyle | Falsy | ReadonlyArray<StyleProp>
