import path from 'node:path'

import type { ResolutionContext } from '../src/types'

import { REACT_NATIVE_COMPONENT_NAMES } from '../../plugin/src/consts'
import { createResolveRequest, DEEP_IMPORTS } from '../src/resolver'

describe.each([
    ['posix', path.posix, '/project'],
    ['windows', path.win32, 'C:\\project'],
] as const)('createResolveRequest on %s', (_, platformPath, projectRoot) => {
    const join = (...segments: Array<string>) => platformPath.join(projectRoot, ...segments)
    const unistylesRoot = join('node_modules', 'react-native-unistyles')
    const componentsDir = platformPath.join(unistylesRoot, 'src', 'components', 'native')
    const componentsIndex = platformPath.join(componentsDir, 'index.ts')
    const deepImport = (name: string) => platformPath.join(componentsDir, 'deep', `${name}.ts`)

    // where Metro resolves each request
    const RESOLUTIONS: Record<string, string> = {
        'react-native': join('node_modules', 'react-native', 'index.js'),
        'react-native/index.js': join('node_modules', 'react-native', 'index.js'),
        'react-native/Libraries/Components/View/View': join(
            'node_modules',
            'react-native',
            'Libraries',
            'Components',
            'View',
            'View.js',
        ),
        'react-native/Libraries/Image/Image': join(
            'node_modules',
            'react-native',
            'Libraries',
            'Image',
            'Image.ios.js',
        ),
        'react-native/Libraries/Text/TextNativeComponent': join(
            'node_modules',
            'react-native',
            'Libraries',
            'Text',
            'TextNativeComponent.js',
        ),
        'react-native/Libraries/Components/View/ViewNativeComponent': join(
            'node_modules',
            'react-native',
            'Libraries',
            'Components',
            'View',
            'ViewNativeComponent.js',
        ),
        'react-native/Libraries/StyleSheet/StyleSheet': join(
            'node_modules',
            'react-native',
            'Libraries',
            'StyleSheet',
            'StyleSheet.js',
        ),
        'react-native-web': join('node_modules', 'react-native-web', 'dist', 'index.js'),
        'react-native-web/dist/exports/View': join(
            'node_modules',
            'react-native-web',
            'dist',
            'exports',
            'View',
            'index.js',
        ),
        'react-native-web/dist/exports/StyleSheet': join(
            'node_modules',
            'react-native-web',
            'dist',
            'exports',
            'StyleSheet',
            'index.js',
        ),
        'react-native-reanimated': join('node_modules', 'react-native-reanimated', 'src', 'index.ts'),
        './image.png': join('src', 'image.png'),
        // Unistyles itself, an ESM import of the app gets lib/module, a require gets lib/commonjs or src
        'react-native-unistyles': platformPath.join(unistylesRoot, 'lib', 'module', 'index.js'),
        'react-native-unistyles/reanimated': platformPath.join(
            unistylesRoot,
            'lib',
            'commonjs',
            'reanimated',
            'index.js',
        ),
        'react-native-unistyles/components/native/View': platformPath.join(
            unistylesRoot,
            'lib',
            'module',
            'components',
            'native',
            'View.native.js',
        ),
        'react-native-unistyles/diagnostics': platformPath.join(unistylesRoot, 'src', 'diagnostics', 'index.ts'),
        [platformPath.join(unistylesRoot, 'src', 'index')]: platformPath.join(unistylesRoot, 'src', 'index.ts'),
        [platformPath.join(unistylesRoot, 'src', 'reanimated', 'index')]: platformPath.join(
            unistylesRoot,
            'src',
            'reanimated',
            'index.ts',
        ),
        [platformPath.join(unistylesRoot, 'src', 'components', 'native', 'View')]: platformPath.join(
            componentsDir,
            'View.tsx',
        ),
        './trackDependencies': platformPath.join(unistylesRoot, 'src', 'core', 'trackDependencies.ts'),
        '../core/trackDependencies': platformPath.join(unistylesRoot, 'lib', 'module', 'core', 'trackDependencies.js'),
        [platformPath.join(unistylesRoot, 'src', 'core', 'trackDependencies')]: platformPath.join(
            unistylesRoot,
            'src',
            'core',
            'trackDependencies.ts',
        ),
    }

    const upstream = jest.fn((_context: ResolutionContext, moduleName: string, platform: string | null) => {
        if (moduleName === './image.png') {
            return { type: 'assetFiles' }
        }

        // on web, Expo resolves react-native to react-native-web
        const filePath =
            RESOLUTIONS[platform === 'web' && moduleName === 'react-native' ? 'react-native-web' : moduleName]

        if (!filePath) {
            throw new Error(`Unexpected request ${moduleName}`)
        }

        return { type: 'sourceFile', filePath }
    })

    const resolveRequest = createResolveRequest({
        unistylesRoot,
        integration: 'withUnistylesConfig',
        upstream,
        path: platformPath,
    })

    const resolve = (origin: string, moduleName: string, platform: string | null = 'ios') =>
        resolveRequest({ originModulePath: origin, resolveRequest: upstream }, moduleName, platform)

    // origins
    const APP = join('src', 'App.tsx')
    const MONOREPO_PACKAGE = platformPath.join(projectRoot, '..', 'packages', 'ui', 'src', 'Button.tsx')
    const LIBRARY = join('node_modules', 'react-native-paper', 'lib', 'module', 'Card.js')
    const SCOPED_LIBRARY = join('node_modules', '@gorhom', 'bottom-sheet', 'src', 'BottomSheet.tsx')
    const BUN_LIBRARY = join(
        'node_modules',
        '.bun',
        'expo-router@6.0.0',
        'node_modules',
        'expo-router',
        'build',
        'Link.js',
    )
    const REANIMATED = join('node_modules', 'react-native-reanimated', 'lib', 'module', 'component', 'View.js')
    const REACT_NATIVE_INTERNAL = join('node_modules', 'react-native', 'Libraries', 'Lists', 'FlatList.js')
    const REACT_NATIVE_PACKAGE = join(
        'node_modules',
        '@react-native',
        'virtualized-lists',
        'Lists',
        'VirtualizedList.js',
    )
    const REACT_NATIVE_WEB_INTERNAL = join(
        'node_modules',
        'react-native-web',
        'dist',
        'exports',
        'ScrollView',
        'index.js',
    )
    const UNISTYLES_INTERNAL = platformPath.join(componentsDir, 'View.tsx')
    // a package whose name starts like a passthrough package
    const LOOKALIKE_LIBRARY = join('node_modules', 'react-native-webview', 'lib', 'WebView.js')

    describe('react-native', () => {
        it.each([
            ['the app', APP],
            ['a package of a monorepo', MONOREPO_PACKAGE],
            ['a library', LIBRARY],
            ['a scoped library', SCOPED_LIBRARY],
            ['a library installed by bun', BUN_LIBRARY],
            ['Reanimated', REANIMATED],
            ['a library named like react-native-web', LOOKALIKE_LIBRARY],
        ])('should resolve to Unistyles from %s', (__, origin) => {
            expect(resolve(origin, 'react-native')).toEqual({ type: 'sourceFile', filePath: componentsIndex })
        })

        it.each([
            ['React Native', REACT_NATIVE_INTERNAL],
            ['@react-native packages', REACT_NATIVE_PACKAGE],
            ['react-native-web', REACT_NATIVE_WEB_INTERNAL],
            ['Unistyles', UNISTYLES_INTERNAL],
        ])('should stay React Native in %s', (__, origin) => {
            expect(resolve(origin, 'react-native')).toEqual({
                type: 'sourceFile',
                filePath: RESOLUTIONS['react-native'],
            })
        })

        it('should not resolve the react-native-worklets Bundle Mode shim back to Unistyles', () => {
            const shim = join('node_modules', 'react-native-worklets', 'bundleMode', 'shims', 'reactNativeShim.js')
            const bundleModeResolveRequest = createResolveRequest({
                unistylesRoot,
                integration: 'withUnistylesConfig',
                upstream: (context, moduleName, platform) =>
                    moduleName === 'react-native' && context.originModulePath !== shim
                        ? { type: 'sourceFile', filePath: shim }
                        : upstream(context, moduleName, platform),
                path: platformPath,
            })
            const resolveFrom = (origin: string) =>
                bundleModeResolveRequest({ originModulePath: origin, resolveRequest: upstream }, 'react-native', 'ios')

            expect(resolveFrom(APP)).toEqual({ type: 'sourceFile', filePath: componentsIndex })
            expect(resolveFrom(componentsIndex)).toEqual({ type: 'sourceFile', filePath: shim })
            expect(resolveFrom(shim)).toEqual({ type: 'sourceFile', filePath: RESOLUTIONS['react-native'] })
        })

        it('should resolve to Unistyles on web, where it resolves to react-native-web', () => {
            expect(resolve(APP, 'react-native', 'web')).toEqual({ type: 'sourceFile', filePath: componentsIndex })
        })

        it('should keep react-native/index.js as an escape hatch', () => {
            expect(resolve(APP, 'react-native/index.js')).toEqual({
                type: 'sourceFile',
                filePath: RESOLUTIONS['react-native/index.js'],
            })
        })
    })

    describe('deep imports', () => {
        it.each([
            ['react-native/Libraries/Components/View/View', 'View'],
            ['react-native/Libraries/Image/Image', 'Image'],
            ['react-native/Libraries/Text/TextNativeComponent', 'TextNativeComponent'],
            ['react-native/Libraries/Components/View/ViewNativeComponent', 'ViewNativeComponent'],
            ['react-native-web/dist/exports/View', 'View'],
        ])('should resolve %s to Unistyles', (moduleName, name) => {
            expect(resolve(LIBRARY, moduleName)).toEqual({ type: 'sourceFile', filePath: deepImport(name) })
        })

        it.each(['react-native/Libraries/StyleSheet/StyleSheet', 'react-native-web/dist/exports/StyleSheet'])(
            'should keep %s',
            (moduleName) => {
                expect(resolve(APP, moduleName)).toEqual({ type: 'sourceFile', filePath: RESOLUTIONS[moduleName] })
            },
        )

        it('should resolve the index of react-native-web to Unistyles', () => {
            expect(resolve(APP, 'react-native-web', 'web')).toEqual({ type: 'sourceFile', filePath: componentsIndex })
        })

        it('should keep deep imports between React Native modules', () => {
            expect(resolve(REACT_NATIVE_INTERNAL, 'react-native/Libraries/Components/View/View')).toEqual({
                type: 'sourceFile',
                filePath: RESOLUTIONS['react-native/Libraries/Components/View/View'],
            })
        })
    })

    describe('one copy of Unistyles', () => {
        it.each([
            ['an ESM import', 'react-native-unistyles', platformPath.join(unistylesRoot, 'src', 'index.ts')],
            [
                'a require',
                'react-native-unistyles/reanimated',
                platformPath.join(unistylesRoot, 'src', 'reanimated', 'index.ts'),
            ],
            [
                'a platform file',
                'react-native-unistyles/components/native/View',
                platformPath.join(componentsDir, 'View.tsx'),
            ],
        ])('should resolve the build of %s to the source, like the swapped components', (__, moduleName, filePath) => {
            expect(resolve(APP, moduleName)).toEqual({ type: 'sourceFile', filePath })
            expect(resolve(LIBRARY, moduleName, 'web')).toEqual({ type: 'sourceFile', filePath })
        })

        it('should keep the source', () => {
            expect(resolve(APP, 'react-native-unistyles/diagnostics')).toEqual({
                type: 'sourceFile',
                filePath: RESOLUTIONS['react-native-unistyles/diagnostics'],
            })
        })
    })

    describe('dependency tracking', () => {
        const trackDependenciesWithMetro = platformPath.join(unistylesRoot, 'src', 'core', 'trackDependencies.metro.ts')

        it('should track the dependencies of StyleSheets, there is no Babel plugin', () => {
            expect(resolve(platformPath.join(unistylesRoot, 'src', 'core', 'index.ts'), './trackDependencies')).toEqual(
                {
                    type: 'sourceFile',
                    filePath: trackDependenciesWithMetro,
                },
            )
        })

        describe('copies of Unistyles', () => {
            const linked = join('apps', 'app', 'node_modules', 'react-native-unistyles')
            const nested = join('node_modules', 'some-library', 'node_modules', 'react-native-unistyles')
            const createResolver = (filePath: string) =>
                createResolveRequest({
                    unistylesRoot,
                    integration: 'withUnistylesConfig',
                    upstream: () => ({ type: 'sourceFile', filePath }),
                    path: platformPath,
                    realpath: (copyRoot) => (copyRoot === linked ? unistylesRoot : copyRoot),
                })
            const resolveFrom = (filePath: string) =>
                createResolver(filePath)(
                    { originModulePath: join('src', 'App.tsx'), resolveRequest: upstream },
                    './trackDependencies',
                    'ios',
                )

            afterEach(() => {
                jest.restoreAllMocks()
            })

            it('should track the dependencies of Unistyles linked from another path', () => {
                const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

                expect(resolveFrom(platformPath.join(linked, 'src', 'core', 'trackDependencies.ts'))).toEqual({
                    type: 'sourceFile',
                    filePath: trackDependenciesWithMetro,
                })
                expect(warn).not.toHaveBeenCalled()
            })

            it('should keep react-native for files of Unistyles linked from another path', () => {
                const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
                const filePath = RESOLUTIONS['react-native']!
                const resolveLinked = createResolver(filePath)

                expect(
                    resolveLinked(
                        {
                            originModulePath: platformPath.join(linked, 'src', 'components', 'native', 'View.tsx'),
                            resolveRequest: upstream,
                        },
                        'react-native',
                        'ios',
                    ),
                ).toEqual({ type: 'sourceFile', filePath })
                expect(warn).not.toHaveBeenCalled()
            })

            it.each([
                ['linked', () => linked],
                ['resolved', () => unistylesRoot],
            ])('should swap react-native for dependencies installed in a %s Unistyles', (_, getRoot) => {
                const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
                const resolveNested = createResolver(RESOLUTIONS['react-native']!)

                expect(
                    resolveNested(
                        {
                            originModulePath: platformPath.join(getRoot(), 'node_modules', 'some-library', 'index.js'),
                            resolveRequest: upstream,
                        },
                        'react-native',
                        'ios',
                    ),
                ).toEqual({ type: 'sourceFile', filePath: componentsIndex })
                expect(warn).not.toHaveBeenCalled()
            })

            it('should warn once about a second copy and keep it', () => {
                const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
                const filePath = platformPath.join(nested, 'src', 'core', 'trackDependencies.ts')
                const resolveNested = createResolver(filePath)
                const context = { originModulePath: join('src', 'App.tsx'), resolveRequest: upstream }

                expect(resolveNested(context, './trackDependencies', 'ios')).toEqual({ type: 'sourceFile', filePath })
                resolveNested(context, './trackDependencies', 'ios')

                expect(warn).toHaveBeenCalledTimes(1)
                expect(warn.mock.calls[0]![0]).toContain(nested)
                // the warning names the integration that runs the resolver
                expect(warn.mock.calls[0]![0]).toContain('withUnistylesConfig handles only')
            })
        })

        it('should track them also when the build is imported', () => {
            expect(
                resolve(
                    platformPath.join(unistylesRoot, 'lib', 'module', 'web', 'registry.js'),
                    '../core/trackDependencies',
                ),
            ).toEqual({ type: 'sourceFile', filePath: trackDependenciesWithMetro })
        })
    })

    it('should keep other packages and non source files', () => {
        expect(resolve(APP, 'react-native-reanimated')).toEqual({
            type: 'sourceFile',
            filePath: RESOLUTIONS['react-native-reanimated'],
        })
        expect(resolve(APP, './image.png')).toEqual({ type: 'assetFiles' })
    })

    it("should resolve with the user's resolveRequest", () => {
        const custom = jest.fn(() => ({ type: 'sourceFile', filePath: join('custom', 'react-native.js') }))
        const withCustom = createResolveRequest({
            unistylesRoot,
            integration: 'withUnistylesConfig',
            upstream: custom,
            path: platformPath,
        })

        withCustom({ originModulePath: REACT_NATIVE_INTERNAL, resolveRequest: upstream }, 'react-native', 'ios')

        expect(custom).toHaveBeenCalled()
    })
})

describe('DEEP_IMPORTS', () => {
    it('should have a module for every component the Babel plugin swaps', () => {
        REACT_NATIVE_COMPONENT_NAMES.forEach((name) => {
            expect(DEEP_IMPORTS).toContain(name)
        })
    })

    it.each(DEEP_IMPORTS)('should have src/components/native/deep/%s.ts', (name) => {
        expect(() =>
            require.resolve(path.join(__dirname, '../../src/components/native/deep', `${name}.ts`)),
        ).not.toThrow()
    })
})
