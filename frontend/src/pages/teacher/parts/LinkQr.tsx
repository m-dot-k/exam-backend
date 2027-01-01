import { useState } from 'react'
import type { LaunchInfo } from '../../../api/types'
import { Button, Modal } from '../../../components/ui'

/** Ссылка на тест и QR-код (ответ POST /launch/ или GET /link/). */
export function LinkQr({ info }: { info: LaunchInfo }) {
  const [big, setBig] = useState(false)
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const src = `data:image/png;base64,${info.qr_png_base64}`

  const copy = async (what: 'link' | 'code') => {
    await navigator.clipboard.writeText(what === 'link' ? info.link : info.link_code)
    setCopied(what)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setBig(true)} className="block w-full" title="Показать крупно">
        <img src={src} alt="QR-код ссылки на тест" className="mx-auto w-full max-w-60 rounded ring-1 ring-slate-200" />
      </button>
      <div className="text-center text-sm text-slate-500">
        Код теста
        <div className="select-all font-mono text-2xl font-semibold text-slate-900">{info.link_code}</div>
      </div>
      <div className="break-all rounded bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">{info.link}</div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => void copy('code')}>
          {copied === 'code' ? 'Скопировано' : 'Копировать код'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void copy('link')}>
          {copied === 'link' ? 'Скопировано' : 'Копировать ссылку'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setBig(true)}>
          На проектор
        </Button>
      </div>

      <Modal open={big} title="Ссылка на тест" onClose={() => setBig(false)} wide>
        <div className="space-y-4 text-center">
          <img
            src={src}
            alt="QR-код ссылки на тест"
            className="mx-auto w-full max-w-md"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="font-mono text-3xl font-semibold text-slate-900">{info.link_code}</div>
          <div className="break-all font-mono text-xl text-slate-800">{info.link}</div>
        </div>
      </Modal>
    </div>
  )
}
