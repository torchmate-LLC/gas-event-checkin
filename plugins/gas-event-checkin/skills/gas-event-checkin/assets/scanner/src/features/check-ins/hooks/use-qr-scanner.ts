import QrScanner from 'qr-scanner'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { classifyCameraFailure } from '../utils/camera-failure'

/**
 * カメラの状態
 * - starting: 起動中（権限の確認を含む）
 * - scanning: 読み取り中
 * - denied: カメラの権限が拒否された
 * - unavailable: カメラが無い・起動できない
 */
export type CameraStatus = 'starting' | 'scanning' | 'denied' | 'unavailable'

type FacingMode = 'environment' | 'user'

/** video 要素にカメラの映像（動いているトラック）が入っているか */
const hasLiveVideo = (video: HTMLVideoElement): boolean => {
    const stream = video.srcObject
    return (
        stream instanceof MediaStream &&
        stream.getVideoTracks().some((track) => track.readyState === 'live')
    )
}

/** 画面に戻ってから、カメラが起動し直したかを確かめるまでの時間（ミリ秒） */
const VISIBILITY_RESTART_CHECK_MS = 3000

/**
 * カメラで QR コードを連続で読み取る。
 *
 * - 読み取りは qr-scanner を使う。BarcodeDetector に対応したブラウザ（Android Chrome など）では BarcodeDetector を使い、
 *   非対応（iOS Safari など）は qr-scanner の JS のデコーダー（Web Worker）にフォールバックする
 * - 背面カメラ（environment）を既定にし、前面・背面を切り替えられる。対応端末ならライト（トーチ）を点けられる
 * - paused の間は検出した値を無視する（結果の表示中・送信中）。カメラは止めない
 *   （qr-scanner の pause はストリームを止めるため、再開のたびにカメラの起動待ちが入る）
 * - 画面を離れたら（アンマウント）カメラを止める
 *
 * video 要素は qr-scanner のインスタンスごとに作り、containerRef の要素に入れる。qr-scanner は止めるときに、
 * 300ms 後にその video 要素のストリームを止めるため、要素を使い回すと作り直した後のストリームまで止められてしまう。
 */
export const useQrScanner = ({
    containerRef,
    onDecode,
    paused,
}: {
    containerRef: RefObject<HTMLElement | null>
    onDecode: (value: string) => void
    paused: boolean
}) => {
    const scannerRef = useRef<QrScanner | null>(null)
    const onDecodeRef = useRef(onDecode)
    const pausedRef = useRef(paused)
    const [status, setStatus] = useState<CameraStatus>('starting')
    const [facingMode, setFacingMode] = useState<FacingMode>('environment')
    const facingModeRef = useRef(facingMode)
    const [hasFlash, setHasFlash] = useState(false)
    const [isFlashOn, setIsFlashOn] = useState(false)
    const [attempt, setAttempt] = useState(0)

    const statusRef = useRef(status)
    // カメラの切替・ライトの切替の途中か（qr-scanner はどちらもカメラを起動し直すことがあり、重なるとストリームが残る）
    const [isBusy, setIsBusy] = useState(false)
    const isBusyRef = useRef(false)

    useEffect(() => {
        onDecodeRef.current = onDecode
        pausedRef.current = paused
        statusRef.current = status
    })

    const refreshFlash = useCallback(async (scanner: QrScanner) => {
        const flash = await scanner.hasFlash().catch(() => false)
        if (scannerRef.current === scanner) {
            setHasFlash(flash)
            setIsFlashOn(false)
        }
    }, [])

    useEffect(() => {
        const container = containerRef.current
        if (!container) {
            return
        }
        const video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        video.setAttribute('aria-hidden', 'true')
        video.className = 'absolute inset-0 size-full object-cover'
        container.prepend(video)

        let isActive = true
        setStatus('starting')
        // 前のスキャナーのライトの状態を引き継がない
        setHasFlash(false)
        setIsFlashOn(false)
        const scanner = new QrScanner(
            video,
            (result) => {
                // 起動できない表示の間は送らない（表示と動きを食い違わせない）
                if (!pausedRef.current && statusRef.current === 'scanning') {
                    onDecodeRef.current(result.data)
                }
            },
            {
                preferredCamera: facingModeRef.current,
                returnDetailedScanResult: true,
                maxScansPerSecond: 10,
            },
        )
        scannerRef.current = scanner
        scanner
            .start()
            .then(() => {
                if (isActive) {
                    setStatus('scanning')
                    void refreshFlash(scanner)
                }
            })
            .catch(async (error: unknown) => {
                const failure = await classifyCameraFailure(error)
                if (isActive) {
                    setStatus(failure)
                }
            })
        // qr-scanner は画面がバックグラウンドになるとカメラを止め、戻ったときに起動し直すが、起動し直しの失敗
        // （ほかのアプリがカメラを使っているなど）を知らせない。戻ってから少し待って映像が無ければ、起動できない表示にする
        let visibilityTimer: ReturnType<typeof setTimeout> | undefined
        const onVisibilityChange = () => {
            clearTimeout(visibilityTimer)
            if (document.visibilityState !== 'visible') {
                return
            }
            visibilityTimer = setTimeout(() => {
                if (isActive && statusRef.current === 'scanning' && !hasLiveVideo(video)) {
                    void classifyCameraFailure(new Error('camera restart failed')).then(
                        (failure) => {
                            if (isActive) {
                                setStatus(failure)
                            }
                        },
                    )
                }
            }, VISIBILITY_RESTART_CHECK_MS)
        }
        document.addEventListener('visibilitychange', onVisibilityChange)
        // 確かめた後にカメラが遅れて起動したら（権限の確認に時間がかかったなど）、読み取り中に戻す
        const onPlaying = () => {
            if (isActive && statusRef.current === 'unavailable') {
                setStatus('scanning')
            }
        }
        video.addEventListener('playing', onPlaying)

        return () => {
            isActive = false
            clearTimeout(visibilityTimer)
            document.removeEventListener('visibilitychange', onVisibilityChange)
            video.removeEventListener('playing', onPlaying)
            scannerRef.current = null
            scanner.destroy()
            video.remove()
        }
    }, [containerRef, attempt, refreshFlash])

    const toggleFlash = useCallback(async () => {
        const scanner = scannerRef.current
        // 読み取り中で、ほかのカメラの操作の途中でないときだけ
        if (!scanner || statusRef.current !== 'scanning' || isBusyRef.current) {
            return
        }
        isBusyRef.current = true
        setIsBusy(true)
        try {
            await scanner.toggleFlash()
            setIsFlashOn(scanner.isFlashOn())
        } catch (error) {
            // ライトを消すとき、qr-scanner はカメラを起動し直す。起動し直せなかったら（映像が無い）、起動できない表示にする
            if (!hasLiveVideo(scanner.$video)) {
                const failure = await classifyCameraFailure(error)
                if (scannerRef.current === scanner) {
                    setStatus(failure)
                }
                return
            }
            // ライトが無い・点けられないだけなら、ライトのボタンを消す
            setHasFlash(false)
        } finally {
            isBusyRef.current = false
            setIsBusy(false)
        }
    }, [])

    /** 前面・背面を切り替える。スキャナーは作り直さず、同じインスタンスでカメラだけを替える */
    const switchCamera = useCallback(async () => {
        const scanner = scannerRef.current
        // 起動中に切り替えると、qr-scanner が古いストリームを止めずに残すことがあるため、読み取り中だけ切り替える
        // 切り替え中に続けて押されたときも同じ（setCamera が並んで走るとストリームが残る）
        if (statusRef.current !== 'scanning' || isBusyRef.current) {
            return
        }
        if (!scanner) {
            return
        }
        isBusyRef.current = true
        setIsBusy(true)
        const previous = facingModeRef.current
        const next: FacingMode = previous === 'environment' ? 'user' : 'environment'
        facingModeRef.current = next
        setFacingMode(next)
        try {
            await scanner.setCamera(next)
            void refreshFlash(scanner)
        } catch (error) {
            // ［再試行］で元のカメラに戻せるよう、切り替える前のカメラに戻す
            facingModeRef.current = previous
            setFacingMode(previous)
            const failure = await classifyCameraFailure(error)
            if (scannerRef.current === scanner) {
                setStatus(failure)
            }
        } finally {
            isBusyRef.current = false
            setIsBusy(false)
        }
    }, [refreshFlash])

    /** カメラの起動をやり直す（「再試行」） */
    const retry = useCallback(() => setAttempt((n) => n + 1), [])

    return {
        status,
        facingMode,
        isBusy,
        hasFlash,
        isFlashOn,
        toggleFlash,
        switchCamera,
        retry,
    }
}
