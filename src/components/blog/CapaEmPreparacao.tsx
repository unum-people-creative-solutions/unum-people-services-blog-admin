'use client'

import { useEffect, useRef, useState } from 'react'

import { blogApi } from '@/lib/api'
import { fraseDaImagemSalva, idDaUrlDaCdn } from '@/lib/estadoDaImagem'

export const INTERVALO_TENTATIVA_MS = 3000
export const PRAZO_FALHA_MS = 120_000

type Estado = 'foto' | 'processando' | 'falhou' | 'recusada'

/**
 * Imagem (capa ou logo) cuja URL já é a da CDN. Enquanto o WebP não existe, o GET falha
 * e o quadro avisa. Quem acabou de enviar o arquivo não usa isto: a prévia
 * fica no blob até o HEAD 200.
 */
export function CapaEmPreparacao({
  src,
  className,
  alt = 'Capa do post',
}: {
  src: string
  className?: string
  alt?: string
}) {
  const [estado, setEstado] = useState<Estado>('foto')
  const [inicio, setInicio] = useState<number | null>(null)
  const [frase, setFrase] = useState('')
  const consultada = useRef<string | null>(null)
  const srcAtual = useRef(src)
  useEffect(() => {
    srcAtual.current = src
  }, [src])

  // Imagem nova: volta ao estado inicial. Ajuste durante a renderização, como
  // recomenda o React, em vez de um efeito que renderiza duas vezes.
  const [srcAnterior, setSrcAnterior] = useState(src)
  if (src !== srcAnterior) {
    setSrcAnterior(src)
    setEstado('foto')
    setInicio(null)
  }

  // A imagem que falhou: pergunta uma vez à API se ela foi recusada. Quem falha em responder segue a espera.
  const consultar = () => {
    const id = idDaUrlDaCdn(src)
    if (id === null || consultada.current === src) return
    consultada.current = src
    const consultado = src
    blogApi
      .getEstadoDaImagem(id)
      .then((resultado) => {
        if (srcAtual.current !== consultado) return
        if (resultado.status === 'recusada' || resultado.status === 'erro') {
          setFrase(fraseDaImagemSalva(resultado.motivo))
          setEstado('recusada')
        }
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (estado !== 'processando' || inicio === null) return
    const id = setInterval(() => {
      if (Date.now() - inicio >= PRAZO_FALHA_MS) {
        setEstado('falhou')
        return
      }
      const probe = new window.Image()
      probe.onload = () => setEstado('foto')
      probe.onerror = () => {}
      probe.src = src
    }, INTERVALO_TENTATIVA_MS)
    return () => clearInterval(id)
  }, [estado, inicio, src])

  if (estado !== 'foto') {
    const texto =
      estado === 'recusada'
        ? `A imagem não pôde ser usada: ${frase}`
        : estado === 'processando'
          ? 'A imagem está sendo preparada.'
          : 'A imagem não ficou pronta.'
    return (
      <span role="img" aria-label={texto} className={className}>
        {texto}
      </span>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => {
        setInicio((atual) => atual ?? Date.now())
        setEstado('processando')
        consultar()
      }}
    />
  )
}
