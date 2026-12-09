import { game } from '../game.js'
import { policeAudio } from './policeAudio.js'

// The police's voices: the radio when they spot you, lose you and give up, and
// officers shouting at you when they first see you close by. Spoken with the
// browser's speech synthesis in a Brazilian Portuguese voice when there is one
// (none: the subtitle alone); the radio's lines open with a squelch. Every line
// is also the HUD's subtitle (`game.policeLine`), with its English.

export const LINES = {
  spotted: [['Suspeito avistado!', 'Suspect spotted!'], ['Achei ele, tá aqui!', 'Found him, he’s here!'], ['Contato visual com o suspeito!', 'Eyes on the suspect!']],
  lost: [['Perdemos o suspeito de vista.', 'We’ve lost sight of the suspect.'], ['Cadê ele? Perdi ele.', 'Where is he? I lost him.'], ['Suspeito fugiu, iniciando as buscas.', 'Suspect got away, starting the search.']],
  cleared: [['Encerrando as buscas.', 'Calling off the search.'], ['Nada por aqui, voltando pra base.', 'Nothing here, heading back.']],
  wreck: [['Viatura batida! Viatura batida!', 'Car down! Car down!'], ['Batemos, ele escapou!', 'We crashed, he got away!']],
  shout: [['Parado! Polícia!', 'Stop! Police!'], ['Mão na cabeça!', 'Hands on your head!'], ['Parado aí!', 'Freeze!']],
  shoutArmed: [['Larga a arma!', 'Drop the gun!'], ['Larga a arma, agora!', 'Drop it, now!']],
  shoutBike: [['Encosta a moto!', 'Pull the bike over!'], ['Desce da moto!', 'Off the bike!']],
}
const RADIO = { spotted: 1, lost: 1, cleared: 1, wreck: 1 }
const GAP = { radio: 3.5, shout: 2.5 } // seconds between lines of each kind

class PoliceVoice {
  constructor() {
    this.voice = undefined
    this.next = { radio: 0, shout: 0 }
    this.n = 0
  }

  pick() {
    if (typeof speechSynthesis === 'undefined') return null
    if (this.voice !== undefined && this.voice !== null) return this.voice
    const voices = speechSynthesis.getVoices()
    if (!voices.length) return null // not loaded yet: ask again next time
    this.voice = voices.find((v) => v.lang === 'pt-BR') || voices.find((v) => v.lang?.startsWith('pt')) || null
    return this.voice
  }

  /** An alert from the police (police.js `alerts`): `armed`, `onBike` what the player is up to, `d` how far off. */
  say(kind, { armed = false, onBike = false, d = 0 } = {}) {
    const radio = !!RADIO[kind]
    const now = performance.now() / 1000
    const slot = radio ? 'radio' : 'shout'
    if (now < this.next[slot]) return
    if (!radio && d > 45) return
    this.next[slot] = now + GAP[slot]
    const set = kind === 'shout' ? (armed ? LINES.shoutArmed : onBike ? LINES.shoutBike : LINES.shout) : LINES[kind]
    if (!set) return
    const [pt, en] = set[this.n++ % set.length]
    game.policeLine = { pt, en, radio, at: performance.now() }
    if (game.muted || game.phase !== 'riding') return
    const voice = this.pick()
    if (!voice) return
    if (radio) policeAudio.squelch()
    const u = new SpeechSynthesisUtterance(pt)
    u.voice = voice
    u.lang = voice.lang
    u.rate = radio ? 1.15 : 1.25
    u.pitch = radio ? 0.85 : 0.75 + (this.n % 3) * 0.12
    u.volume = radio ? 0.75 : Math.max(0.25, 1 - d / 50)
    speechSynthesis.cancel()
    setTimeout(() => speechSynthesis.speak(u), radio ? 140 : 0)
  }

  stop() {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }
}

export const policeVoice = new PoliceVoice()
