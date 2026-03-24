import { useCallback, useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";

const META_APP_ID = import.meta.env.VITE_META_APP_ID;
const META_CONFIG_ID = import.meta.env.VITE_META_CONFIG_ID;
const META_API_VERSION = import.meta.env.VITE_META_API_VERSION || "v24.0";

function parseEventPayload(raw) {
  if (!raw) return null;

  let data = raw;

  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }

  const candidates = [
    data,
    data?.data,
    data?.payload,
    data?.sessionInfo,
    data?.session_info,
    data?.current_step,
  ].filter(Boolean);

  for (const item of candidates) {
    const wabaId =
      item?.waba_id ||
      item?.whatsapp_business_account_id ||
      item?.business_account_id ||
      null;

    const phoneNumberId =
      item?.phone_number_id ||
      item?.business_phone_number_id ||
      item?.whatsapp_phone_number_id ||
      null;

    if (wabaId || phoneNumberId) {
      return {
        waba_id: wabaId ? String(wabaId) : null,
        phone_number_id: phoneNumberId ? String(phoneNumberId) : null,
      };
    }
  }

  return null;
}

export default function BotaoConectarWhatsApp({
  className = "",
  onSuccess,
  onError,
  children = "Conectar WhatsApp",
}) {
  const [sdkReady, setSdkReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");

  const codeRef = useRef(null);
  const sessionInfoRef = useRef({
    waba_id: null,
    phone_number_id: null,
  });
  const requestSentRef = useRef(false);

  const enviarParaBackend = useCallback(async () => {
    if (requestSentRef.current) return;

    const code = codeRef.current;
    const { waba_id, phone_number_id } = sessionInfoRef.current;

    if (!code || !waba_id || !phone_number_id) return;

    requestSentRef.current = true;
    setLoading(true);
    setErro("");

    try {
      const token = localStorage.getItem("vaiterplay_token");

      const { data } = await apiClient.post(
        "/api/meta/oauth",
        {
          code,
          waba_id,
          phone_number_id,
        },
        {
          headers: token
            ? { Authorization: `Bearer ${token}` }
            : undefined,
        }
      );

      onSuccess?.(data);
    } catch (err) {
      requestSentRef.current = false;

      const message =
        err?.response?.data?.error ||
        err?.message ||
        "Erro ao concluir conexão com a Meta.";

      setErro(message);
      onError?.(message, err);
    } finally {
      setLoading(false);
    }
  }, [onError, onSuccess]);

  useEffect(() => {
    const handleMessage = (event) => {
      const parsed = parseEventPayload(event?.data);
      if (!parsed) return;

      if (parsed.waba_id) {
        sessionInfoRef.current.waba_id = parsed.waba_id;
      }

      if (parsed.phone_number_id) {
        sessionInfoRef.current.phone_number_id = parsed.phone_number_id;
      }

      enviarParaBackend();
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [enviarParaBackend]);

  useEffect(() => {
    if (window.FB) {
      setSdkReady(true);
      return;
    }

    window.fbAsyncInit = function fbAsyncInit() {
      window.FB.init({
        appId: META_APP_ID,
        cookie: true,
        xfbml: false,
        version: META_API_VERSION,
      });

      setSdkReady(true);
    };

    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.src = "https://connect.facebook.net/en_US/sdk.js";

    document.body.appendChild(script);

    return () => {
      // mantém o SDK carregado
    };
  }, []);

  const handleConnect = useCallback(() => {
    setErro("");

    if (!META_APP_ID || !META_CONFIG_ID) {
      const message =
        "Faltam VITE_META_APP_ID e/ou VITE_META_CONFIG_ID no .env do frontend.";
      setErro(message);
      onError?.(message);
      return;
    }

    if (!window.FB) {
      const message = "SDK do Facebook ainda não carregou.";
      setErro(message);
      onError?.(message);
      return;
    }

    requestSentRef.current = false;
    codeRef.current = null;
    sessionInfoRef.current = {
      waba_id: null,
      phone_number_id: null,
    };

    setLoading(true);

    window.FB.login(
      (response) => {
        const code = response?.authResponse?.code;

        if (!code) {
          setLoading(false);
          const message = "A Meta não retornou o code do Embedded Signup.";
          setErro(message);
          onError?.(message, response);
          return;
        }

        codeRef.current = String(code);
        enviarParaBackend();
      },
      {
        config_id: META_CONFIG_ID,
        response_type: "code",
        override_default_response_type: true,
        scope:
          "whatsapp_business_management,whatsapp_business_messaging",
      }
    );
  }, [enviarParaBackend, onError]);

  return (
    <div>
      <button
        type="button"
        className={className}
        onClick={handleConnect}
        disabled={!sdkReady || loading}
      >
        {loading ? "Conectando..." : children}
      </button>

      {erro ? (
        <p style={{ marginTop: 8, color: "#b91c1c", fontSize: 14 }}>
          {erro}
        </p>
      ) : null}
    </div>
  );
}