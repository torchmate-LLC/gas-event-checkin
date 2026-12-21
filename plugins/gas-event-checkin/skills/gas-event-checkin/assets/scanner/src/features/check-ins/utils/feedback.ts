/**
 * 読み取り・受付の結果を、画面のほかに振動と効果音で知らせる。
 * 効果音の ON/OFF は端末ごとに localStorage に持つ（個人情報は含まない）。
 */

const SOUND_SETTING_KEY = 'gas-checkin:sound'

/** 効果音を鳴らす設定か（既定は ON） */
export const isSoundEnabled = (): boolean => {
    try {
        return localStorage.getItem(SOUND_SETTING_KEY) !== 'off'
    } catch {
        return true
    }
}

export const setSoundEnabled = (enabled: boolean): void => {
    try {
        localStorage.setItem(SOUND_SETTING_KEY, enabled ? 'on' : 'off')
    } catch {
        // プライベートブラウズなどで保存できなくても、受付は続けられる
    }
}

/** QR を検出したときの振動（対応端末だけ） */
export const vibrate = (): void => {
    if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(100)
    }
}

let audioContext: AudioContext | null = null

/**
 * 効果音を鳴らせる状態にする。ブラウザは、ユーザーが画面を操作する前に作った AudioContext を止めた（suspended）ままにするため、
 * タップ・キー操作のときに作って resume する。起動時に 1 回だけ呼ぶ。
 * - タッチの pointerdown はユーザーの操作（user activation）として扱われないため、pointerup・touchend・click・keydown で行う
 * - アプリを裏に回すと止まる（iOS では interrupted）ことがあるため、待ち受けは外さず、操作のたびに止まっていれば resume する
 * 振動（navigator.vibrate）も、一度も操作していないページでは効かない（ブラウザの制約）。
 */
export const setupFeedbackUnlock = (): void => {
    if (typeof AudioContext === 'undefined') {
        return
    }
    const unlock = () => {
        try {
            audioContext ??= new AudioContext()
            resumeIfStopped(audioContext)
        } catch {
            // AudioContext を作れない端末では、効果音なしで受付を続ける
        }
    }
    for (const event of ['pointerup', 'touchend', 'click', 'keydown'] as const) {
        window.addEventListener(event, unlock, { passive: true })
    }
}

/** 止まっていれば（suspended・interrupted）再開する */
const resumeIfStopped = (context: AudioContext): void => {
    if (context.state !== 'running') {
        void context.resume().catch(() => {
            // 次の操作でもう一度試す
        })
    }
}

/** 成功は高い 2 音、失敗は低い 1 音 */
const TONES: Record<
    'success' | 'failure',
    { frequency: number; start: number; duration: number }[]
> = {
    success: [
        { frequency: 880, start: 0, duration: 0.09 },
        { frequency: 1320, start: 0.1, duration: 0.12 },
    ],
    failure: [{ frequency: 220, start: 0, duration: 0.35 }],
}

/** 効果音を鳴らす（設定が OFF・Web Audio 非対応なら何もしない） */
export const playSound = (kind: 'success' | 'failure'): void => {
    if (!isSoundEnabled() || typeof AudioContext === 'undefined') {
        return
    }
    try {
        audioContext ??= new AudioContext()
        const context = audioContext
        resumeIfStopped(context)
        for (const tone of TONES[kind]) {
            const oscillator = context.createOscillator()
            const gain = context.createGain()
            oscillator.type = 'sine'
            oscillator.frequency.value = tone.frequency
            gain.gain.value = 0.2
            oscillator.connect(gain).connect(context.destination)
            const startAt = context.currentTime + tone.start
            oscillator.start(startAt)
            oscillator.stop(startAt + tone.duration)
        }
    } catch {
        // 効果音が鳴らせなくても、受付は続けられる
    }
}
