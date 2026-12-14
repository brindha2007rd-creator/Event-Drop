import React, { useState } from 'react';
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const SAMPLE_QUESTIONS = [
  'What events are happening this week?',
  'Are there any upcoming dance competitions?',
  'Which events are open for registration?',
  'Are there any beginner-friendly workshops?',
  'What is my next registered event?',
];

export function AiAssistantDrawer() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! Ask me anything about verified EVENT DROP events, deadlines, open seats, cross-department eligibility, or your next registered event.',
    },
  ]);

  async function askQuestion(question: string) {
    const clean = question.trim();
    if (!clean || loading) return;
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: clean },
    ]);
    setInput('');
    setLoading(true);
    try {
      const res = await apiRequest<{ answer: string }>('/api/ai/assistant', {
        method: 'POST',
        body: { question: clean },
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: res.answer },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err.message || 'I could not reach the EVENT DROP Assistant right now.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open AI Event Assistant"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-30 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#2E3D28] text-[#E8E9DF] shadow-lg flex items-center gap-2 text-sm font-medium hover:bg-[#2E3D28]/90 transition-transform active:scale-[0.98]"
        >
          <Sparkles className="h-4 w-4 text-[#A9B887]" aria-hidden="true" />
          <span>Event Assistant</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-end sm:p-6">
          <div className="w-full sm:max-w-md h-[82vh] sm:h-[600px] rounded-t-3xl sm:rounded-3xl bg-[#F5F6F0] text-[#2E3D28] border border-[#2E3D28]/15 shadow-2xl flex flex-col overflow-hidden">
            <div className="bg-[#2E3D28] text-[#E8E9DF] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MessageCircle className="h-5 w-5 text-[#A9B887]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-sm font-semibold">AI Event Assistant</h3>
                  <p className="text-[11px] text-[#A9B887]">
                    Grounded in verified EVENT DROP records
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-white/10 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Suggestion Chips */}
            <div className="px-4 py-2.5 border-b border-[#2E3D28]/10 flex gap-1.5 overflow-x-auto bg-[#E8E9DF]/60">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askQuestion(q)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-[#2E3D28]/12 text-xs whitespace-nowrap hover:bg-[#A9B887]/30 shrink-0"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Chat Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-auto bg-[#2E3D28] text-[#E8E9DF]'
                      : 'bg-white border border-[#2E3D28]/12 text-[#2E3D28]'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {loading && (
                <div className="max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs bg-white border border-[#2E3D28]/12 text-[#2E3D28]/70">
                  Checking verified EVENT DROP schedule...
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askQuestion(input);
              }}
              className="p-3 border-t border-[#2E3D28]/10 bg-white flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about dates, venues, deadlines..."
                className="flex-1 min-h-[42px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/15 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send question"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] flex items-center justify-center disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
