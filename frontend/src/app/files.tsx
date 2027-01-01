/** Файлы отчётов на телефоне: сохранить, затем открыть или отправить через меню Android. */
import { FileOpener } from '@capacitor-community/file-opener'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button, ErrorBox, Modal } from '../components/ui'

interface SavedFile {
  name: string
  uri: string
  type: string
  /** Где искать файл вручную */
  place: string
}

let current: SavedFile | null = null
const listeners = new Set<() => void>()

function show(file: SavedFile | null) {
  current = file
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function saveFile(blob: Blob, name: string) {
  const data = await toBase64(blob)
  const write = (directory: Directory) =>
    Filesystem.writeFile({ path: `Exam/${name}`, data, directory, recursive: true })

  let place = `Документы/Exam/${name}`
  try {
    await write(Directory.Documents)
  } catch {
    // Старый Android не пускает в «Документы» без разрешения — сохраняем в папку приложения
    await write(Directory.External)
    place = 'папке приложения. Чтобы переложить его, нажмите «Отправить»'
  }
  // открывать и отправлять надёжнее копию из кэша: к нему другим приложениям доступ выдаётся всегда
  const { uri } = await write(Directory.Cache)
  show({ name, uri, place, type: blob.type })
}

export function SavedFileDialog() {
  const file = useSyncExternalStore(subscribe, () => current)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setError(null), [file])

  const open = async () => {
    if (!file) return
    try {
      await FileOpener.open({ filePath: file.uri, contentType: file.type || undefined })
    } catch {
      setError('На телефоне нет программы для этого файла. Отправьте его на другое устройство.')
    }
  }

  // закрытие меню «Поделиться» без выбора плагин считает ошибкой — это не ошибка
  const share = () => file && void Share.share({ title: file.name, files: [file.uri] }).catch(() => {})

  return (
    <Modal
      open={file !== null}
      title="Файл сохранён"
      onClose={() => show(null)}
      footer={
        <>
          <Button variant="secondary" onClick={share}>
            Отправить
          </Button>
          <Button onClick={() => void open()}>Открыть</Button>
        </>
      }
    >
      <p className="break-words text-sm text-slate-700">{file?.name}</p>
      <p className="break-words text-sm text-slate-500">Сохранён в: {file?.place}</p>
      <ErrorBox error={error} />
    </Modal>
  )
}
