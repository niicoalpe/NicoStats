import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, AlertTriangle, ArrowLeft } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  saveFootbarStatus,
  extractFunctionErrorMessage,
} from '../lib/footbar';

export function FootbarCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const processedRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    // Evita doble intercambio del authorization_code (de un solo uso) en React.StrictMode
    if (processedRef.current) return;
    processedRef.current = true;

    const handleCallback = async () => {
      const oauthError = searchParams.get('error');
      const oauthErrorDesc = searchParams.get('error_description');
      const code = searchParams.get('code');

      if (oauthError) {
        navigate('/ajustes', {
          replace: true,
          state: {
            footbarAlert: {
              type: 'error',
              message:
                oauthErrorDesc ||
                `Autorización cancelada o rechazada por Footbar (${oauthError}).`,
            },
          },
        });
        return;
      }

      if (!code) {
        navigate('/ajustes', {
          replace: true,
          state: {
            footbarAlert: {
              type: 'error',
              message: 'No se recibió ningún código OAuth (code) desde Footbar.',
            },
          },
        });
        return;
      }

      if (!isSupabaseConfigured || !supabase) {
        setErrorMessage(
          'Supabase no está configurado en .env. No es posible invocar la función footbar-auth.'
        );
        return;
      }

      try {
        const { data, error } = await supabase.functions.invoke('footbar-auth', {
          body: { code },
        });

        if (error || !data?.ok) {
          const message = await extractFunctionErrorMessage(
            error,
            data,
            'No se pudo completar el intercambio de tokens con Footbar.'
          );
          saveFootbarStatus({ connected: false });
          navigate('/ajustes', {
            replace: true,
            state: {
              footbarAlert: {
                type: 'error',
                message,
              },
            },
          });
          return;
        }

        saveFootbarStatus({
          connected: true,
          expiresAt: data.expires_at || null,
        });

        navigate('/ajustes', {
          replace: true,
          state: {
            footbarAlert: {
              type: 'success',
              message:
                data.message ||
                'Cuenta de Footbar vinculada correctamente. Ya puedes sincronizar tus sesiones.',
            },
          },
        });
      } catch (err) {
        saveFootbarStatus({ connected: false });
        navigate('/ajustes', {
          replace: true,
          state: {
            footbarAlert: {
              type: 'error',
              message:
                err instanceof Error
                  ? err.message
                  : 'Error inesperado al conectar con Footbar.',
            },
          },
        });
      }
    };

    handleCallback();
  }, [navigate, searchParams]);

  return (
    <div className="mx-auto max-w-md py-16">
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-6 text-center space-y-4">
        {errorMessage ? (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-white">
                Error de vinculación
              </h2>
              <p className="text-sm text-slate-400">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/ajustes', { replace: true })}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0B0F19] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver a Ajustes</span>
            </button>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10B981]/15 text-[#10B981]">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-white">
                Conectando con Footbar...
              </h2>
              <p className="text-xs text-slate-400">
                Intercambiando código OAuth 2.0 y guardando tus credenciales de
                forma segura en Supabase.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
