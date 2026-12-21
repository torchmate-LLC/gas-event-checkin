/** カメラを起動できなかった理由 */
export type CameraFailure = 'denied' | 'unavailable'

const isPermissionError = (error: unknown): boolean =>
    error instanceof DOMException &&
    (error.name === 'NotAllowedError' || error.name === 'SecurityError')

/**
 * カメラを起動できなかった理由を、権限の拒否（denied）とそれ以外（カメラが無いなど。unavailable）に分ける。
 *
 * qr-scanner は getUserMedia の例外を握りつぶして 'Camera not found.' を投げ直すため、例外からは区別できない。
 * Permissions API（camera）で拒否されているかを確かめる。使えない・決まらない（prompt）ときは unavailable とし、
 * ［再試行］で権限の確認からやり直してもらう（判定のために getUserMedia を呼ぶと、権限の確認が続けて出てしまうため）。
 */
export const classifyCameraFailure = async (error: unknown): Promise<CameraFailure> => {
    if (isPermissionError(error)) {
        return 'denied'
    }
    try {
        const status = await navigator.permissions.query({ name: 'camera' as PermissionName })
        return status.state === 'denied' ? 'denied' : 'unavailable'
    } catch {
        // camera の問い合わせに対応していないブラウザ
        return 'unavailable'
    }
}
