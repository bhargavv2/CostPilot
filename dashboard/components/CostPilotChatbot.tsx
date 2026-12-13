"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Maximize2,
  MessageSquare,
  Minimize2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import {
  buildChatbotContext,
  ChatTurn,
  DEFAULT_CHAT_PROMPTS,
  runCostPilotChatbot,
} from "@/lib/chatbot";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  provider?: string;
}

/**
 * Renders lightweight inline markdown (**bold** and `code`) safely as React nodes without raw HTML.
 */
function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((segment, index) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong key={index} className="font-semibold text-zinc-100">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith("`") && segment.endsWith("`") && segment.length > 2) {
      return (
        <code
          key={index}
          className="px-1 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/70 font-mono text-[10.5px] text-zinc-200"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={index}>{segment}</React.Fragment>;
  });
}

export default function CostPilotChatbot() {
  const { user, awsConnection, liveScan, isSandboxMode } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [streamingMeta, setStreamingMeta] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [followUpPrompts, setFollowUpPrompts] = useState<string[]>(DEFAULT_CHAT_PROMPTS);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const awsContext = useMemo(
    () => buildChatbotContext(liveScan, isSandboxMode),
    [liveScan, isSandboxMode]
  );

  // Restore user-scoped session chat history across page navigation
  useEffect(() => {
    if (!user?.email) return;
    try {
      const raw = sessionStorage.getItem(`costpilot_chat_${user.email.toLowerCase()}`);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMessage[];
        if (Array.isArray(parsed)) setMessages(parsed);
      } else {
        setMessages([]);
      }
    } catch {
      setMessages([]);
    }
  }, [user?.email]);

  useEffect(() => {
    if (!user?.email) return;
    try {
      sessionStorage.setItem(
        `costpilot_chat_${user.email.toLowerCase()}`,
        JSON.stringify(messages.slice(-20))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, user?.email]);

  // Smooth auto-scroll whenever messages, thinking dots, or streamed words update
  useEffect(() => {
    if (!isOpen) return;
    bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isThinking, streamingText, isOpen]);

  // Clean up streaming timer on unmount
  useEffect(() => {
    return () => {
      if (streamTimerRef.current) clearInterval(streamTimerRef.current);
    };
  }, []);

  if (!user) {
    return null;
  }

  const welcomeMessage: ChatMessage = {
    id: "welcome",
    role: "assistant",
    provider: awsContext.mode === "live" ? "Live AWS" : awsContext.mode === "demo" ? "Sample Data" : "Advisor",
    text: awsContext.connected
      ? [
          `Hi! I analyze **${awsContext.accountLabel}** and give simple steps to lower your AWS bill and strengthen your architecture.`,
          `- Current monthly spend: **$${awsContext.monthlySpend.toFixed(2)}/mo** -> target **~$${awsContext.recommendedSpend.toFixed(2)}/mo** (**-${awsContext.savingsPercentage}%**).`,
          "Ask any question below — every answer stays focused on practical improvements.",
        ].join("\n")
      : [
          "Hi! Ask me about lowering EC2, EBS, RDS, or networking costs, or connect your read-only AWS account anytime to analyze your live setup.",
        ].join("\n"),
  };

  const visibleMessages = messages.length > 0 ? messages : [welcomeMessage];

  const streamAnswerToChat = (fullAnswer: string, providerLabel: string) => {
    if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }

    const tokens = fullAnswer.split(/(\s+)/);
    let cursor = 0;
    const step = tokens.length > 120 ? 4 : 2;
    setIsThinking(false);
    setStreamingMeta(providerLabel);
    setStreamingText("");

    streamTimerRef.current = setInterval(() => {
      cursor = Math.min(tokens.length, cursor + step);
      const partial = tokens.slice(0, cursor).join("");
      setStreamingText(partial);

      if (cursor >= tokens.length) {
        if (streamTimerRef.current) {
          clearInterval(streamTimerRef.current);
          streamTimerRef.current = null;
        }
        setStreamingText(null);
        setStreamingMeta(undefined);
        setMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            role: "assistant",
            text: fullAnswer,
            provider: providerLabel,
          },
        ]);
        inputRef.current?.focus();
      }
    }, 18);
  };

  const handleClear = () => {
    if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setIsThinking(false);
    setStreamingText(null);
    setStreamingMeta(undefined);
    setMessages([]);
    setFollowUpPrompts(DEFAULT_CHAT_PROMPTS);
    if (user?.email) {
      try {
        sessionStorage.removeItem(`costpilot_chat_${user.email.toLowerCase()}`);
      } catch {
        // Ignore
      }
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSend = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || isThinking || streamingText !== null) return;

    const existingTurns: ChatTurn[] = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: "user",
      text: question,
    };

    setMessages((prev) => (prev.length > 0 ? [...prev, userMsg] : [welcomeMessage, userMsg]));
    setInput("");
    setIsThinking(true);

    try {
      if (isSandboxMode) {
        await new Promise((r) => setTimeout(r, 220));
        const localRes = await runCostPilotChatbot({
          question,
          context: awsContext,
          history: existingTurns,
        });
        setFollowUpPrompts(localRes.suggestedPrompts);
        streamAnswerToChat(
          localRes.answer,
          localRes.provider === "scope-guard" ? "Scope Guard" : "Demo Advisor"
        );
        return;
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          context: awsContext,
          history: existingTurns,
        }),
      });

      // If user is in stateless preview without a NextAuth cookie yet, respond seamlessly offline without error wall
      if (res.status === 401) {
        const localRes = await runCostPilotChatbot({
          question,
          context: awsContext,
          history: existingTurns,
        });
        setFollowUpPrompts(localRes.suggestedPrompts);
        streamAnswerToChat(
          localRes.answer,
          localRes.provider === "scope-guard" ? "Scope Guard" : "Smart Rules"
        );
        return;
      }

      const data = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        provider?: string;
        model?: string;
        suggestedPrompts?: string[];
        error?: string;
      };

      if (!res.ok || !data.ok || !data.answer) {
        streamAnswerToChat(
          data.error || "Please wait a moment and try asking your AWS question again.",
          "Notice"
        );
        return;
      }

      if (Array.isArray(data.suggestedPrompts) && data.suggestedPrompts.length > 0) {
        setFollowUpPrompts(data.suggestedPrompts);
      }

      const badge =
        data.provider === "gemini-free"
          ? `Gemini Free (${data.model || "flash"})`
          : data.provider === "scope-guard"
          ? "Scope Guard"
          : "Smart Rules";

      streamAnswerToChat(data.answer, badge);
    } catch {
      const fallback = await runCostPilotChatbot({
        question,
        context: awsContext,
        history: existingTurns,
      });
      setFollowUpPrompts(fallback.suggestedPrompts);
      streamAnswerToChat(fallback.answer, "Offline Rules");
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AWS Improvement Chatbot"
          className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-zinc-700 bg-[#111114] hover:bg-zinc-900 text-zinc-100 shadow-2xl transition-all text-xs font-medium"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <Sparkles className="w-3.5 h-3.5 text-zinc-300" />
          <span>Ask AWS Advisor</span>
        </button>
      ) : (
        <div
          className={`${
            expanded ? "w-[94vw] sm:w-[560px] h-[680px]" : "w-[94vw] sm:w-[430px] h-[590px]"
          } max-h-[84vh] flex flex-col rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden transition-all duration-200 animate-fade-in`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-zinc-800 bg-[#09090b] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                <MessageSquare className="w-3.5 h-3.5 text-zinc-200" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-100 truncate">
                  AWS Improvement Advisor
                </p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {awsConnection
                    ? `Connected · #${awsConnection.accountId.slice(-4)}`
                    : "Simple-English Cost & Architecture Insights"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="New chat"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? "Compact view" : "Expand view"}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chatbot"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Guardrail Info Strip */}
          <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-950/60 flex items-center gap-2 text-[11px] text-zinc-400 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>AWS improvements only · Account IDs &amp; keys auto-masked</span>
          </div>

          {/* Scrollable ChatGPT-style Conversation Viewport */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4 text-xs scroll-smooth">
            {visibleMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-100 text-zinc-900 px-3.5 py-2.5 text-xs font-medium leading-relaxed shadow-sm">
                    {msg.text}
                  </div>
                ) : (
                  <div className="w-full max-w-[94%] space-y-1.5">
                    <div className="rounded-2xl rounded-tl-sm bg-zinc-900/80 border border-zinc-800/90 px-3.5 py-3 text-zinc-200 leading-relaxed space-y-1.5">
                      {msg.text.split("\n").map((line, idx) =>
                        line.startsWith("- ") ? (
                          <p
                            key={idx}
                            className="pl-3.5 relative before:content-['•'] before:absolute before:left-0 before:text-emerald-400"
                          >
                            {renderInlineFormatting(line.slice(2))}
                          </p>
                        ) : (
                          <p key={idx}>{renderInlineFormatting(line)}</p>
                        )
                      )}
                    </div>
                    <div className="flex items-center justify-between px-1 text-[10px] text-zinc-500">
                      <span>{msg.provider || "CostPilot Advisor"}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 hover:text-zinc-300 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Animated ChatGPT Thinking Bubble */}
            {isThinking && (
              <div className="flex flex-col items-start">
                <div className="rounded-2xl rounded-tl-sm bg-zinc-900/80 border border-zinc-800/90 px-4 py-3 flex items-center gap-2 text-zinc-400">
                  <span className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" />
                  </span>
                  <span className="text-[11px]">Analyzing your AWS architecture...</span>
                </div>
              </div>
            )}

            {/* Smooth Typewriter Streaming Assistant Response */}
            {streamingText !== null && (
              <div className="flex flex-col items-start w-full max-w-[94%] space-y-1">
                <div className="rounded-2xl rounded-tl-sm bg-zinc-900/80 border border-zinc-800/90 px-3.5 py-3 text-zinc-200 leading-relaxed space-y-1.5 w-full">
                  {streamingText.split("\n").map((line, idx) =>
                    line.startsWith("- ") ? (
                      <p
                        key={idx}
                        className="pl-3.5 relative before:content-['•'] before:absolute before:left-0 before:text-emerald-400"
                      >
                        {renderInlineFormatting(line.slice(2))}
                      </p>
                    ) : (
                      <p key={idx}>{renderInlineFormatting(line)}</p>
                    )
                  )}
                  <span className="inline-block w-1.5 h-3.5 bg-emerald-400 align-middle animate-pulse ml-0.5" />
                </div>
                {streamingMeta && (
                  <span className="px-1 text-[10px] text-zinc-500">{streamingMeta}</span>
                )}
              </div>
            )}

            <div ref={bottomAnchorRef} className="h-1" />
          </div>

          {/* Dynamic Context-Aware Suggestion Chips */}
          <div className="px-3.5 py-2 border-t border-zinc-800/80 bg-[#0d0d10] flex flex-wrap gap-1.5 shrink-0">
            {followUpPrompts.slice(0, 3).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isThinking || streamingText !== null}
                onClick={() => void handleSend(prompt)}
                className="px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 transition-colors disabled:opacity-45 text-left"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Smooth ChatGPT-Style Auto-Submitting Prompt Bar Cleanly Below */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(input);
            }}
            className="p-3 border-t border-zinc-800 bg-[#09090b] flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend(input);
                }
              }}
              placeholder="Ask a question about your AWS cost or setup..."
              maxLength={600}
              className="flex-1 glass-input py-2 px-3 text-xs resize-none min-h-[36px] max-h-[96px] leading-relaxed"
            />
            <button
              type="submit"
              disabled={isThinking || streamingText !== null || !input.trim()}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-900 transition-colors disabled:opacity-35 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
