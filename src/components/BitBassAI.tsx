import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Language, Track } from "../types/music";
import "./BitBassAI.css";

export type BitBassTrack = {
  id: string;
  title: string;
  artist: string;
  duration?: string;
  coverUrl?: string;
  catalogTrack?: Track;
};

export type BitBassAIReply = {
  message: string;
  playlist?: {
    id?: string;
    name: string;
    tracks: BitBassTrack[];
  };
};

type Props = {
  /** Send the user's request to your existing backend/Gemini integration. */
  onSendMessage: (
    message: string,
    history: { role: "user" | "assistant"; content: string }[]
  ) => Promise<BitBassAIReply>;
  /** Connect this to the app's existing player. */
  onPlayPlaylist?: (tracks: BitBassTrack[], playlistName: string, startIndex?: number) => void;
  /** Optional: persist playlist using the app's existing save function. */
  onSavePlaylist?: (playlist: { id?: string; name: string; tracks: BitBassTrack[] }) => Promise<void> | void;
  /** Active language. */
  lang?: Language;
  /** Optional loading label / greeting. */
  greeting?: string;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  playlist?: BitBassAIReply["playlist"];
};

const SUGGESTIONS_PT = [
  "Rock para viajar",
  "Músicas para treinar",
  "Relaxar à noite",
  "Hits dos anos 90",
];

const SUGGESTIONS_EN = [
  "Road trip rock",
  "Workout energy mix",
  "Late night chill",
  "90s greatest hits",
];

export default function BitBassAI({
  onSendMessage,
  onPlayPlaylist,
  onSavePlaylist,
  lang = "pt-BR",
  greeting,
}: Props) {
  const defaultGreeting =
    greeting ||
    (lang === "pt-BR"
      ? "Oi! Qual é o clima de hoje? Me conta o que você quer ouvir."
      : "Hey! What vibe are we spinning today? Tell me what you want to hear.");

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: defaultGreeting },
  ]);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop?.();
    },
    []
  );

  const send = async (text = input) => {
    const value = text.trim();
    if (!value || busy) return;

    const next = [...messages, { role: "user" as const, content: value }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setNotice("");

    try {
      const history = next.map(({ role, content }) => ({ role, content }));
      const reply = await onSendMessage(value, history);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: reply.message, playlist: reply.playlist },
      ]);
    } catch (error) {
      const errMsg =
        error instanceof Error && error.message
          ? error.message
          : lang === "pt-BR"
            ? "Não consegui completar seu pedido agora. Tente novamente."
            : "Could not complete your request right now. Please try again.";
      setNotice(errMsg);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setNotice(
        lang === "pt-BR"
          ? "O reconhecimento de voz não está disponível neste navegador. Você pode digitar seu pedido."
          : "Voice recognition is not available in this browser. Please type your request."
      );
      return;
    }

    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = lang === "pt-BR" ? "pt-BR" : "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setInput(transcript);
      setListening(false);
    };
    recognition.onerror = () => {
      setListening(false);
      setNotice(
        lang === "pt-BR"
          ? "Não consegui ouvir. Verifique a permissão do microfone e tente novamente."
          : "Could not hear you. Check microphone permission and try again."
      );
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
    setNotice("");
  };

  const speak = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "pt-BR" ? "pt-BR" : "en-US";
    window.speechSynthesis.speak(utterance);
  };

  const handleSave = async (
    playlist: NonNullable<BitBassAIReply["playlist"]>,
    key: string
  ) => {
    if (!onSavePlaylist || savedKeys[key]) return;
    await onSavePlaylist(playlist);
    setSavedKeys((prev) => ({ ...prev, [key]: true }));
  };

  const suggestions = lang === "pt-BR" ? SUGGESTIONS_PT : SUGGESTIONS_EN;

  return (
    <div className="bbai-stack">
      {/* Main-home replacement card: compact trigger that opens the bitBasS AI chat */}
      <button className="bbai-feature-card" onClick={() => setOpen(true)} type="button">
        <span className="bbai-orb">
          <span>✦</span>
        </span>
        <span className="bbai-feature-copy">
          <strong>bitBasS AI</strong>
          <small>
            {lang === "pt-BR"
              ? "Seu DJ pessoal. Peça uma playlist."
              : "Your personal DJ. Ask for a playlist."}
          </small>
        </span>
        <span className="bbai-feature-arrow">›</span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="bbai-backdrop"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
          <section className="bbai-panel" role="dialog" aria-modal="true" aria-label="bitBasS AI">
            <header className="bbai-header">
              <div className="bbai-brand">
                <span className="bbai-orb bbai-orb-small">✦</span>
                <span>
                  <strong>bitBasS AI</strong>
                  <small>{lang === "pt-BR" ? "Seu DJ pessoal" : "Your personal DJ"}</small>
                </span>
              </div>
              <button
                type="button"
                className="bbai-close"
                onClick={() => setOpen(false)}
                aria-label={lang === "pt-BR" ? "Fechar" : "Close"}
              >
                ×
              </button>
            </header>

            <div className="bbai-chat">
              {messages.map((message, index) => {
                const playlistKey = message.playlist?.id || `pl_${index}`;
                const isSaved = Boolean(savedKeys[playlistKey]);
                return (
                  <div key={index} className={`bbai-message ${message.role}`}>
                    <div className="bbai-bubble">
                      {message.content}
                      {message.role === "assistant" && (
                        <button
                          className="bbai-speak"
                          type="button"
                          onClick={() => speak(message.content)}
                          title={lang === "pt-BR" ? "Ouvir resposta" : "Listen to reply"}
                        >
                          🔊
                        </button>
                      )}
                    </div>
                    {message.playlist && (
                      <div className="bbai-playlist">
                        <div className="bbai-playlist-title">
                          <span className="bbai-cover">♫</span>
                          <span>
                            <strong>{message.playlist.name}</strong>
                            <small>
                              {message.playlist.tracks.length}{" "}
                              {lang === "pt-BR" ? "músicas" : "songs"}
                            </small>
                          </span>
                        </div>
                        <div className="bbai-track-list">
                          {message.playlist.tracks.slice(0, 5).map((track, trIdx) => (
                            <button
                              type="button"
                              className="bbai-track bbai-track-btn"
                              key={track.id}
                              onClick={() => {
                                onPlayPlaylist?.(
                                  message.playlist!.tracks,
                                  message.playlist!.name,
                                  trIdx
                                );
                                setOpen(false);
                              }}
                            >
                              <span className="bbai-track-cover">
                                {track.coverUrl ? <img src={track.coverUrl} alt="" /> : "♪"}
                              </span>
                              <span>
                                <strong>{track.title}</strong>
                                <small>{track.artist}</small>
                              </span>
                              {track.duration && <small>{track.duration}</small>}
                            </button>
                          ))}
                          {message.playlist.tracks.length > 5 && (
                            <small className="bbai-more">
                              + {message.playlist.tracks.length - 5}{" "}
                              {lang === "pt-BR" ? "faixas" : "tracks"}
                            </small>
                          )}
                        </div>
                        <div className="bbai-playlist-actions">
                          <button
                            type="button"
                            className="bbai-primary"
                            onClick={() => {
                              onPlayPlaylist?.(message.playlist!.tracks, message.playlist!.name, 0);
                              setOpen(false);
                            }}
                          >
                            ▶ {lang === "pt-BR" ? "Reproduzir" : "Play"}
                          </button>
                          {onSavePlaylist && (
                            <button
                              type="button"
                              className={`bbai-secondary ${isSaved ? "saved" : ""}`}
                              onClick={() => void handleSave(message.playlist!, playlistKey)}
                            >
                              {isSaved
                                ? lang === "pt-BR"
                                  ? "✓ Salva"
                                  : "✓ Saved"
                                : lang === "pt-BR"
                                  ? "♡ Salvar"
                                  : "♡ Save"}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {busy && (
                <div className="bbai-typing">
                  {lang === "pt-BR"
                    ? "bitBasS AI está preparando sua seleção"
                    : "bitBasS AI is crafting your mix"}
                  <span>•••</span>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {messages.length === 1 && (
              <div className="bbai-suggestions">
                {suggestions.map((item) => (
                  <button
                    type="button"
                    key={item}
                    onClick={() => void send(item)}
                    disabled={busy}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
            {notice && <div className="bbai-notice">{notice}</div>}
            <form
              className="bbai-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <button
                type="button"
                className={`bbai-mic ${listening ? "active" : ""}`}
                onClick={toggleVoice}
                aria-label={lang === "pt-BR" ? "Falar pedido" : "Speak request"}
              >
                🎙
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  lang === "pt-BR" ? "Converse com seu DJ..." : "Chat with your DJ..."
                }
                aria-label={
                  lang === "pt-BR" ? "Mensagem para bitBasS AI" : "Message for bitBasS AI"
                }
              />
              <button
                className="bbai-send"
                type="submit"
                disabled={!input.trim() || busy}
                aria-label={lang === "pt-BR" ? "Enviar" : "Send"}
              >
                ↑
              </button>
            </form>
            <p className="bbai-footnote">
              {lang === "pt-BR"
                ? "As playlists usam músicas disponíveis no catálogo da bitBasS."
                : "Playlists use real songs available in the bitBasS catalog."}
            </p>
          </section>
        </div>,
          document.body
        )}
    </div>
  );
}
