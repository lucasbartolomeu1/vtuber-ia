import { useEffect, useRef } from 'react';
import { stripEmotionTags } from '../lib/emotionParser';
import { getTwitchRoleLabel } from '../lib/twitchRoles';
import type { ChatMessage } from '../types/chat';

interface ChatLogProps {
  messages: ChatMessage[];
  partialResponse: string;
}

export function ChatLog({ messages, partialResponse }: ChatLogProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partialResponse]);

  return (
    <div className="chat-log">
      {messages.length === 0 && !partialResponse && (
        <div className="chat-empty">Digite uma mensagem para conversar</div>
      )}
      {messages.map((msg) => (
        <div key={msg.id} className={`chat-message chat-message-${msg.role}`}>
          <div className="chat-role">
            {msg.role === 'assistant' ? (
              'IA'
            ) : msg.source === 'twitch' && msg.authorRole ? (
              <span className="chat-role-line">
                <span
                  className={`chat-role-badge is-${msg.authorRole}${msg.authorIsFounder ? ' is-founder' : ''}`}
                >
                  {getTwitchRoleLabel(msg.authorRole, msg.authorIsFounder)}
                </span>
                <span>{msg.authorName || 'Twitch'}</span>
              </span>
            ) : msg.source === 'mic' ? (
              <span className="chat-role-line">
                <span className="chat-role-badge is-streamer">Streamer (Mic)</span>
                <span>Você</span>
              </span>
            ) : msg.source === 'idle' ? (
              <span className="chat-role-line">
                <span className="chat-role-badge is-idle">Puxar assunto</span>
              </span>
            ) : (
              'Você'
            )}
          </div>
          <div className="chat-content">
            {msg.role === 'assistant' ? stripEmotionTags(msg.content) : msg.content}
          </div>
        </div>
      ))}
      {stripEmotionTags(partialResponse) && (
        <div className="chat-message chat-message-assistant">
          <div className="chat-role">IA</div>
          <div className="chat-content chat-content-partial">
            {stripEmotionTags(partialResponse)}
            <span className="typing-cursor">▍</span>
          </div>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
