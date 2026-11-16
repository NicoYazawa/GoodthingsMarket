import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AssistantChatResult, AssistantProductCard } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAssistantChat } from '../../api/assistant.js';
import { Button } from '../../components/ui/Button.js';
import { Price } from '../../components/ui/Price.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { trackEvent } from '../../lib/track.js';

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  fallback?: boolean;
  products?: AssistantProductCard[];
}

let messageSeq = 0;
const nextId = () => `m${++messageSeq}`;

export function AssistantPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const chat = useAssistantChat();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const locale = i18n.language === 'zh-CN' ? 'zh' : 'en';

  function send() {
    const message = input.trim();
    if (message === '' || chat.isPending) return;
    setMessages((prev) => [...prev, { id: nextId(), role: 'user', text: message }]);
    setInput('');
    chat.mutate(
      { message, locale },
      {
        onSuccess: (result: AssistantChatResult) => {
          setMessages((prev) => [
            ...prev,
            { id: nextId(), role: 'assistant', text: result.reply, fallback: result.fallback, products: result.products },
          ]);
        },
        onError: (error) => {
          const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
          toast.show(errorMessage(i18n.language, code), 'danger');
        },
      },
    );
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-3xl flex-col">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-ink">{t('assistant.title')}</h1>
        <p className="mt-1 text-sm text-ink-3">{t('assistant.sub')}</p>
      </div>

      <div className="flex-1 space-y-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="rounded-box border border-dashed border-line bg-card p-6 text-sm text-ink-2">
            <p>{t('assistant.welcome')}</p>
            <ul className="mt-3 space-y-1 text-ink-3">
              <li>· {t('assistant.example1')}</li>
              <li>· {t('assistant.example2')}</li>
            </ul>
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            {message.role === 'user' ? (
              <p className="max-w-[80%] rounded-box bg-brand px-4 py-2.5 text-sm text-white">{message.text}</p>
            ) : (
              <div className="max-w-[90%] space-y-3">
                {message.fallback && (
                  <p role="status" className="rounded-card bg-accent-soft px-3 py-2 text-xs text-accent-strong">
                    {t('assistant.fallbackNote')}
                  </p>
                )}
                <p className="rounded-box border border-line bg-card px-4 py-2.5 text-sm text-ink">{message.text}</p>
                {message.products && message.products.length > 0 && (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {message.products.map((product) => (
                      <li key={product.productId}>
                        <Link
                          to={`/products/${product.productId}`}
                          onClick={() =>
                            trackEvent({ type: 'PRODUCT_CLICK', source: 'AI_ASSISTANT', productId: product.productId })
                          }
                          className="flex gap-3 rounded-box border border-line bg-card p-3 hover:shadow-[var(--shadow-md)]"
                        >
                          {product.imageUrl && (
                            <img src={product.imageUrl} alt="" className="h-16 w-14 shrink-0 rounded-card object-cover" />
                          )}
                          <div className="min-w-0 space-y-1">
                            <p className="line-clamp-1 text-sm font-medium text-ink">{product.name}</p>
                            <p className="text-xs text-ink-3">{product.reason}</p>
                            <Price value={product.price} />
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        ))}
        {chat.isPending && <p className="text-sm text-ink-3">{t('assistant.thinking')}</p>}
      </div>

      <form
        className="sticky bottom-0 mt-4 flex items-end gap-2 rounded-box border border-line bg-card p-3"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          aria-label={t('assistant.inputLabel')}
          placeholder={t('assistant.inputPlaceholder')}
          value={input}
          rows={2}
          maxLength={500}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          className="flex-1 resize-none rounded-card border border-line bg-bg px-3 py-2 text-sm"
        />
        <Button type="submit" loading={chat.isPending}>
          {t('assistant.send')}
        </Button>
      </form>
    </div>
  );
}
