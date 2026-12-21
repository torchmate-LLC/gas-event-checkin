import { afterEach, describe, expect, it, vi } from 'vitest'

import { classifyCameraFailure } from './camera-failure'

const stubPermission = (query: () => Promise<{ state: PermissionState }>) =>
    vi.stubGlobal('navigator', { ...navigator, permissions: { query } })

describe('classifyCameraFailure', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('権限の例外そのものなら denied', async () => {
        expect(await classifyCameraFailure(new DOMException('', 'NotAllowedError'))).toBe('denied')
    })

    it('Permissions API で拒否されていれば denied、許可されていれば unavailable', async () => {
        stubPermission(() => Promise.resolve({ state: 'denied' }))
        expect(await classifyCameraFailure('Camera not found.')).toBe('denied')

        stubPermission(() => Promise.resolve({ state: 'granted' }))
        expect(await classifyCameraFailure('Camera not found.')).toBe('unavailable')
    })

    it('Permissions API で決まらない・使えなければ unavailable（権限の確認を自分で出さない）', async () => {
        const getUserMedia = vi.fn()
        Object.assign(navigator, { mediaDevices: { getUserMedia } })

        stubPermission(() => Promise.resolve({ state: 'prompt' }))
        expect(await classifyCameraFailure('Camera not found.')).toBe('unavailable')

        stubPermission(() => Promise.reject(new TypeError('camera is not a valid permission name')))
        expect(await classifyCameraFailure('Camera not found.')).toBe('unavailable')

        expect(getUserMedia).not.toHaveBeenCalled()
    })
})
