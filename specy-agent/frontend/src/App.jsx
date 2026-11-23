
import { useState } from "react";
import {
  Bot,
  Plus,
  MessageSquare,
  Send,
  PanelLeftClose,
  Sparkles,
  FlaskConical,
  Bug,
  Code2,
} from "lucide-react";
import "./App.css";

const API_BASE_URL = (import.meta.env.VITE_SPECY_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

const suggestions = [
  {
    icon: FlaskConical,
    title: "Create test cases",
    description: "Generate tests for a login page",
  },
  {
    icon: Bug,
    title: "Analyze a bug",
    description: "Help investigate a test failure",
  },
  {
    icon: Code2,
    title: "Review test code",
    description: "Improve a Playwright test",
  },
];

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  async function sendMessage(text = input) {
    const message = text.trim();

    if (!message || loading) return;

    setMessages((previous) => [
      ...previous,
      { role: "user", content: message },
    ]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });

      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }

      const data = await response.json();

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: data.reply,
          sources: data.sources || [],
          model_used: data.model_used || null,
        },
      ]);
    } catch {
      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content:
            "I couldn't complete that request. Check that the Specy backend is running and configured, then try again.",
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  function startNewChat() {
    setMessages([]);
    setInput("");
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <aside className="sidebar">
          <div className="sidebar-header">
            <div className="brand">
              <div className="brand-icon">
                <Bot size={21} />
              </div>
              <span>specy</span>
            </div>

            <button
              className="icon-button"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar"
            >
              <PanelLeftClose size={19} />
            </button>
          </div>

          <button className="new-chat-button" onClick={startNewChat}>
            <Plus size={18} />
            <span>New chat</span>
          </button>

          <div className="sidebar-section-label">YOUR WORKSPACE</div>

          <div className="sidebar-link active">
            <MessageSquare size={17} />
            <span>AI Assistant</span>
          </div>

          <div className="sidebar-link">
            <FlaskConical size={17} />
            <span>Test workspace</span>
            <span className="soon-label">Soon</span>
          </div>

          <div className="sidebar-link">
            <Bug size={17} />
            <span>Failure analysis</span>
            <span className="soon-label">Soon</span>
          </div>

          <div className="sidebar-bottom">
            <div className="status-dot" />
            <div>
              <div className="connection-title">Specy Agent</div>
              <div className="connection-subtitle">Local development</div>
            </div>
            <span className="online-dot" />
          </div>
        </aside>
      )}

      <main className="main-panel">
        <header className="topbar">
          {!sidebarOpen && (
            <button
              className="icon-button"
              onClick={() => setSidebarOpen(true)}
              title="Open sidebar"
            >
              <PanelLeftClose size={19} />
            </button>
          )}

          <div className="topbar-title">
            <span>Specy</span>
            <span className="model-badge">
              <Sparkles size={12} />
              QA Assistant
            </span>
          </div>

          <div className="topbar-right">
            <span className="environment-label">LOCAL</span>
          </div>
        </header>

        <section className="chat-area">
          {messages.length === 0 ? (
            <div className="welcome-screen">
              <div className="welcome-icon">
                <Sparkles size={27} />
              </div>

              <div className="welcome-eyebrow">
                YOUR AI QUALITY ENGINEER
              </div>

              <h1>
                Let's build
                <br />
                <span>better software.</span>
              </h1>

              <p className="welcome-description">
                I'm Specy, your AI QA assistant. Ask me about test
                cases, software quality, bugs, or automated testing.
              </p>

              <div className="suggestion-grid">
                {suggestions.map((item) => {
                  const Icon = item.icon;

                  return (
                    <button
                      className="suggestion-card"
                      key={item.title}
                      onClick={() => sendMessage(item.description)}
                    >
                      <Icon size={19} className="suggestion-icon" />
                      <span className="suggestion-title">{item.title}</span>
                      <span className="suggestion-description">
                        {item.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="messages-list">
              {messages.map((message, index) => (
                <div
                  className={`message-row ${message.role}`}
                  key={`${index}-${message.role}`}
                >
                  <div className="message-avatar">
                    {message.role === "assistant" ? (
                      <Bot size={19} />
                    ) : (
                      "Y"
                    )}
                  </div>

                  <div className="message-content">
                    <div className="message-author">
                      {message.role === "assistant" ? "Specy" : "You"}
                    </div>
                    <div className="message-text">
                      {message.content}
                      {message.sources && message.sources.length > 0 && (
                        <div
                          style={{
                            marginTop: "0.75rem",
                            paddingTop: "0.5rem",
                            borderTop: "1px solid rgba(255,255,255,0.08)",
                          }}
                        >
                          <div
                            style={{
                              fontSize: "0.75rem",
                              color: "#a1a1aa",
                              marginBottom: "0.35rem",
                              display: "flex",
                              alignItems: "center",
                              gap: "0.35rem",
                            }}
                          >
                            <Sparkles size={13} style={{ color: "#a3e635" }} />
                            <span>Retrieved Evidence ({message.sources.length})</span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: "0.4rem",
                            }}
                          >
                            {message.sources.map((s, i) => (
                              <span
                                key={i}
                                style={{
                                  fontSize: "0.7rem",
                                  padding: "0.2rem 0.5rem",
                                  borderRadius: "0.375rem",
                                  background: "rgba(255,255,255,0.05)",
                                  border: "1px solid rgba(255,255,255,0.1)",
                                  color: "#e4e4e7",
                                }}
                              >
                                {s.source_type}: {s.title} ({Math.round(s.similarity * 100)}%)
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {loading && (
                <div className="message-row assistant">
                  <div className="message-avatar">
                    <Bot size={19} />
                  </div>
                  <div className="message-content">
                    <div className="message-author">Specy</div>
                    <div className="typing-indicator">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <footer className="composer-area">
          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  handleSubmit(event);
                }
              }}
              placeholder="Ask Specy anything about software testing..."
              rows={1}
              disabled={loading}
            />

            <button
              className="send-button"
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Send message"
            >
              <Send size={17} />
            </button>
          </form>

          <p className="composer-note">
            Specy is in early development. Verify important results.
          </p>
        </footer>
      </main>
    </div>
  );
}
