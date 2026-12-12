import { useId } from 'react'
import './UpLoader.css'

const LOGO = '/logo-up-loader.webp'

// Um caminho só: braço do U, base do U, a dobra em arco em torno do canto de dentro (183, 405) e o P.
const U = 'M61 80 L61 400 L154.5 454.4'
const ATE_O_P =
  `${U} L160.1 456.3 L165.9 457.7 L171.6 458.4 L177.4 458.5 L183 458 L188.5 456.9 L193.7 455.3 ` +
  'L198.6 453.1 L203.3 450.5 L207.5 447.4 L211.3 444 L214.7 440.2 L217.6 436.2 L220.1 431.9 ' +
  'L222 427.5 L223.4 423 L224.3 418.4 L224.7 413.9 L224.6 409.4 L224 405 L224 46 L426 160 L426 232'
// A diagonal do P passa por trás da coluna na logo; este último trecho a corta em vertical.
const COM_A_DIAGONAL = `${ATE_O_P} L203 383`

export interface UpLoaderProps {
  /** Largura em px; a altura segue a proporção da logo. */
  tamanho: number
  /** Texto acessível. Sem ele o loader é decorativo (aria-hidden). */
  rotulo?: string
}

export function UpLoader({ tamanho, rotulo }: UpLoaderProps) {
  const sufixo = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const m = `up-m${sufixo}`
  const ku = `up-ku${sufixo}`
  const kc = `up-kc${sufixo}`
  const kp = `up-kp${sufixo}`
  const kd = `up-kd${sufixo}`
  const g = `up-g${sufixo}`
  const a = `up-a${sufixo}`

  return (
    <svg
      className="up-loader"
      viewBox="0 0 461 541"
      width={tamanho}
      {...(rotulo ? { role: 'img', 'aria-label': rotulo } : { 'aria-hidden': true })}
    >
      <defs>
        <mask id={m} maskUnits="userSpaceOnUse" x="0" y="0" width="461" height="541" style={{ maskType: 'luminance' }}>
          <g clipPath={`url(#${ku})`}>
            <path className="up-fita" d={U} pathLength="0.2924" fill="none" stroke="#fff" strokeWidth="132" strokeLinejoin="round" />
          </g>
          <g clipPath={`url(#${kc})`}>
            <path className="up-fita" d={ATE_O_P} pathLength="0.8161" fill="none" stroke="#fff" strokeWidth="300" strokeLinejoin="bevel" />
          </g>
          <g clipPath={`url(#${kp})`}>
            <path className="up-fita" d={ATE_O_P} pathLength="0.8161" fill="none" stroke="#fff" strokeWidth="104" strokeLinejoin="round" />
          </g>
          <g clipPath={`url(#${kd})`}>
            <path className="up-fita" d={COM_A_DIAGONAL} pathLength="1" fill="none" stroke="#fff" strokeWidth="104" strokeLinejoin="round" />
          </g>
        </mask>
        <clipPath id={ku}>
          <polygon points="-200,-200 183,-200 183,405 32,664 -200,900" />
        </clipPath>
        <clipPath id={kc}>
          <polygon points="182,404 483,404 483,705 31,705 31,663" />
        </clipPath>
        <clipPath id={kp}>
          <rect x="183" y="-200" width="500" height="605" />
        </clipPath>
        <clipPath id={kd}>
          <rect x="264" y="-100" width="400" height="800" />
        </clipPath>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={a} maskUnits="userSpaceOnUse" x="0" y="0" width="461" height="541" style={{ maskType: 'alpha' }}>
          <image href={LOGO} width="461" height="541" />
        </mask>
      </defs>
      <image className="up-ghost" href={LOGO} width="461" height="541" />
      <image href={LOGO} width="461" height="541" mask={`url(#${m})`} />
      <g mask={`url(#${a})`}>
        <g transform="skewX(-20)">
          <rect className="up-sheen" x="40" y="-80" width="150" height="720" fill={`url(#${g})`} />
        </g>
      </g>
    </svg>
  )
}
