import { radio } from '../radio/radio.js'

// The bike radio's display, bottom right: the station on the dial, opening up
// for a few seconds when it changes or a new song starts to show the song and
// artist (or, live, the style and whether it has connected). Read from the
// radio on the HUD's tick, like the rest of the HUD.

const OPEN_MS = 6000

export default function RadioDisplay({ touch, onTurn }) {
  const info = radio.info()
  const volume = performance.now() - radio.volumeAt < 1600
  const open = performance.now() - radio.changedAt < OPEN_MS || info.status === 'Sem sinal' || volume
  const playing = radio.audible && (info.type === 'gen' || info.status === 'Ao vivo')
  return (
    <div className={`radio ${info.type}${open ? ' open' : ''}${playing ? ' playing' : ''}`} style={{ '--radio': info.colour || '#ff5a4a' }}>
      <div className="radio-row">
        {info.type === 'gen' && <span className="radio-freq">{info.freq}</span>}
        {info.type === 'live' && <span className="radio-freq live"><i />Ao vivo</span>}
        <span className="radio-name">{info.name}</span>
        <span className="radio-eq" aria-hidden="true"><i /><i /><i /><i /></span>
        {touch
          ? <button className="radio-turn" aria-label="Next station" onClick={() => onTurn(1)}>›</button>
          : <span className="radio-keys"><kbd>Q</kbd><kbd>E</kbd></span>}
      </div>
      {volume && <div className="radio-more radio-volume-row">
        <span>Volume</span><div className="radio-vol"><div style={{ width: `${radio.volume * 100}%` }} /></div><b>{Math.round(radio.volume * 100)}</b>
      </div>}
      {open && !volume && <div className="radio-more">
        {info.type === 'gen' && <><b>{info.title}</b><span>{info.artist}</span></>}
        {info.type === 'live' && <><b>{info.pending ? 'Real stations, live' : info.name}</b>
          <span>{info.genre} · {info.status || 'Sintonizando…'}{info.status === 'Sem sinal' && (touch ? ' · › next station' : ' · E next station')}</span></>}
        {info.type === 'off' && <span>{touch ? '› to switch on' : 'E to switch on'}</span>}
      </div>}
    </div>
  )
}
