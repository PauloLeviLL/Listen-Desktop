import { useEffect, useState } from 'react';
import type { Update } from '@tauri-apps/plugin-updater';

export function UpdateNotice() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [status, setStatus] = useState<'idle' | 'installing' | 'error'>('idle');

  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window) || import.meta.env.DEV) return;
    import('@tauri-apps/plugin-updater')
      .then(({ check }) => check({ timeout: 15000 }))
      .then(setUpdate)
      .catch((error) => console.warn('[Updater] Verificação falhou:', error));
  }, []);

  if (!update) return null;

  const install = async () => {
    setStatus('installing');
    try {
      await update.downloadAndInstall();
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (error) {
      console.error('[Updater] Instalação falhou:', error);
      setStatus('error');
    }
  };

  return (
    <div role="alertdialog" aria-label="Atualização disponível" className="fixed right-4 bottom-28 z-50 w-80 rounded-xl border border-line bg-surface p-4 shadow-xl">
      <p className="text-sm">
        {status === 'error'
          ? 'Não foi possível atualizar. Verifique a internet e tente de novo.'
          : `A versão ${update.version} está disponível. O Listen será reiniciado.`}
      </p>
      <div className="mt-3 flex justify-end gap-2 text-sm">
        <button type="button" disabled={status === 'installing'} onClick={() => setUpdate(null)} className="px-3 py-1.5 text-pale-slate disabled:opacity-50">
          Depois
        </button>
        <button type="button" disabled={status === 'installing'} onClick={() => void install()} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-black disabled:opacity-50">
          {status === 'installing' ? 'Atualizando…' : 'Atualizar agora'}
        </button>
      </div>
    </div>
  );
}
