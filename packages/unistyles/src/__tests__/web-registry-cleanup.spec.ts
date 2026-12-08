import * as unistyles from '../web/services'

type DOM = { window: Window & typeof globalThis }

// The React Native preset can't run in the jsdom environment, so the tests bring their own document
const { JSDOM } = jest.requireActual('jsdom') as { JSDOM: new () => DOM }

const registry = unistyles.services.registry

// An element styled by its class and connected the way a Unistyles component's ref connects it
const connectedElement = (hash: string) => {
    const element = document.createElement('div')

    element.className = hash
    registry.connect(element, hash)

    return element
}

// the registry checks the document once the commit is done
const afterCommit = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
    globalThis.document = new JSDOM().window.document
})

afterAll(() => {
    // @ts-expect-error the node environment has no document
    delete globalThis.document
})

describe('web registry cleanup', () => {
    it('drops the rule of a style no element uses anymore', async () => {
        const { hash } = registry.add({ marginBottom: 17 })
        const element = connectedElement(hash)

        document.body.appendChild(element)
        element.remove()

        registry.remove(element, hash)
        await afterCommit()

        expect(registry.css.getStyles()).not.toContain(`.${hash}{`)
    })

    it('keeps the rule while an element outside the document still uses the style', async () => {
        const { hash } = registry.add({ marginBottom: 19 })
        const replaced = connectedElement(hash)

        document.body.appendChild(replaced)

        // One commit replaces the element: the old one leaves the document, and the new one connects
        // inside a portal container that is attached to the document only later
        replaced.remove()
        registry.remove(replaced, hash)
        connectedElement(hash)
        await afterCommit()

        expect(registry.css.getStyles()).toContain(`.${hash}{margin-bottom:19px;}`)
        expect(registry.add({ marginBottom: 19 }).existingHash).toBe(true)
    })

    // https://github.com/jpudysz/react-native-unistyles/issues/1402
    it('keeps the rule of an element hidden by Suspense or Activity without searching the document', async () => {
        const { hash } = registry.add({ marginBottom: 23 })
        const hidden = connectedElement(hash)
        const querySelector = jest.spyOn(document, 'querySelector')

        document.body.appendChild(hidden)

        // React detaches the refs of a hidden subtree, but its elements stay in the document
        registry.remove(hidden, hash)
        await afterCommit()

        expect(querySelector).not.toHaveBeenCalled()
        expect(registry.css.getStyles()).toContain(`.${hash}{margin-bottom:23px;}`)
    })

    it('drops the old rule of a mounted element whose style changed', async () => {
        const { hash } = registry.add({ marginBottom: 29 })
        const element = connectedElement(hash)

        document.body.appendChild(element)

        // the element stays in the document with a new class
        element.className = 'other'
        registry.remove(element, hash)
        await afterCommit()

        expect(registry.css.getStyles()).not.toContain(`.${hash}{`)
    })
})
