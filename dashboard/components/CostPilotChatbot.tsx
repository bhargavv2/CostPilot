"use client";

import React, { useMemo, useRef, useState } from "react";
import { Loader2, MessageSquare, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import { useAuth } from "./AuthContext";
import {
  buildChatbotContext,
  DEFAULT_CHAT_PROMPTS,
  runCostPilotChatbot,
} from "@/lib/chatbot";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  provider?: string;
}

export default function CostPilotChatbot() {
  const { user, awsConnection, liveScan, isSandboxMode } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const listRef = useRef<HTMLDivElement | null>(null);

  const awsContext = useMemo(
    () => buildChatbotContext(liveScan, isSandboxMode),
    [liveScan, isSandboxMode]
  );

  if (!user) {
    return null;
  }

  const scrollToBottom = () => {
    setTimeout(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }, 40);
  };

  const welcomeMessage: ChatMessage = {
    id: "welcome",
    role: "assistant",
    provider: awsContext.mode === "live" ? "Ready" : "Advisor",
    text: awsContext.connected
      ? [
          `Hi! I look at ${awsContext.accountLabel} and give simple ways to cut AWS waste and improve your architecture.`,
          `- Current monthly spend: $${awsContext.monthlySpend.toFixed(2)}/mo -> target ~$${awsContext.recommendedSpend.toFixed(2)}/mo.`,
          "Pick a question below or type your own AWS question!",
        ].join("\n")
      : [
          "Hi! Connect your read-only AWS account or try Sample Data to unlock personalized cost and architecture improvements.",
          "You can also ask how CostPilot keeps Terraform changes safe!",
        ].join("\n"),
  };

  const visibleMessages = messages.length > 0 ? messages : [welcomeMessage];

  const handleSend = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: "user",
      text: question,
    };
    const nextHistory = [...(messages.length > 0 ? messages : [welcomeMessage]), userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);
    scrollToBottom();

    try {
      if (isSandboxMode) {
        const localRes = await runCostPilotChatbot({
          question,
          context: awsContext,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            role: "assistant",
            text: localRes.answer,
            provider: "Demo Advisor",
          },
        ]);
        return;
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          context: awsContext,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        provider?: string;
        model?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.answer) {
        setMessages((prev) => [
          ...prev,
          {
            id: `bot-err-${Date.now()}`,
            role: "assistant",
            text:
              data.error ||
              "Could not generate an insight right now. Try refreshing your session or checking your connection.",
            provider: "Notice",
          },
        ]);
        return;
      }

      const badge =
        data.provider === "gemini-free"
          ? `Gemini Free (${data.model || "flash"})`
          : data.provider === "scope-guard"
          ? "Scope Guard"
          : "Smart Rules";

      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          role: "assistant",
          text: data.answer || "",
          provider: badge,
        },
      ]);
    } catch {
      const fallback = await runCostPilotChatbot({
        question,
        context: awsContext,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-fb-${Date.now()}`,
          role: "assistant",
          text: fallback.answer,
          provider: "Offline Rules",
        },
      ]);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AWS Improvement Chatbot"
          className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-zinc-700 bg-[#111114] hover:bg-zinc-900 text-zinc-100 shadow-2xl transition-colors text-xs font-medium"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <Sparkles className="w-3.5 h-3.5 text-zinc-300" />
          <span>Ask AWS Advisor</span>
        </button>
      ) : (
        <div className="w-[92vw] sm:w-[400px] max-h-[540px] flex flex-col rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="px-4 py-3 border-b border-zinc-800 bg-[#09090b] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                <MessageSquare className="w-3.5 h-3.5 text-zinc-200" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-100 truncate">
                  AWS Improvement Advisor
                </p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {awsConnection ? `Connected · #${awsConnection.accountId.slice(-4)}` : "Cost & Architecture Insights"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chatbot"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Guardrail Info Strip */}
          <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-950/60 flex items-center gap-2 text-[11px] text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Simple-English AWS improvements only · Secrets masked</span>
          </div>

          {/* Message List */}
          <div
            ref={listRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs max-h-[320px]"
          >
            {visibleMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2.5 leading-relaxed ${
                    msg.role === "user"
                      ? "bg-zinc-100 text-zinc-900 font-medium"
                      : "bg-zinc-900/90 border border-zinc-800 text-zinc-200"
                  }`}
                >
                  {msg.text.split("\n").map((line, idx) => (
                    <p
                      key={idx}
                      className={
                        line.startsWith("- ")
                          ? "pl-2.5 relative before:content-['•'] before:absolute before:left-0 before:text-emerald-400 mt-1"
                          : idx > 0
                          ? "mt-1.5"
                          : ""
                      }
                    >
                      {line.startsWith("- ") ? line.slice(2) : line}
                    </p>
                  ))}
                </div>
                {msg.provider && msg.role === "assistant" && (
                  <span className="mt-1 px-1 text-[10px] text-zinc-500">{msg.provider}</span>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-zinc-400 text-[11px] px-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing your AWS setup...</span>
              </div>
            )}
          </div>

          {/* Quick Suggestion Chips */}
          <div className="px-3.5 py-2 border-t border-zinc-800/80 bg-[#0d0d10] flex gap-1.5 overflow-x-auto">
            {DEFAULT_CHAT_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => void handleSend(prompt)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(input);
            }}
            className="p-3 border-t border-zinc-800 bg-[#09090b] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask how to improve your AWS cost or setup..."
              maxLength={600}
              className="flex-1 glass-input py-2 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="p-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-900 transition-colors disabled:opacity-40 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
