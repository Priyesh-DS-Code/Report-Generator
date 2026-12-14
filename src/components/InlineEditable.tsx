import React, { useRef, useEffect } from 'react';

interface InlineEditableProps {
  value: string;
  onChange: (nextValue: string) => void;
  ariaLabel: string;
  className?: string;
  multiline?: boolean;
  type?: 'text' | 'number';
  min?: number;
  max?: number;
  suffix?: string;
}

/**
 * Direct Microsoft Word-style contentEditable inline field.
 * Syncs external value updates ONLY when unfocused so cursor position never jumps while typing.
 */
export const InlineEditable: React.FC<InlineEditableProps> = ({
  value,
  onChange,
  ariaLabel,
  className = '',
  multiline = false,
  type = 'text',
  min,
  max,
  suffix = '',
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement === el) return;
    if (el.textContent !== value) {
      el.textContent = value;
    }
  }, [value]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const raw = (el.textContent ?? '').trim();

    if (type === 'number') {
      const numericText = raw.replace(/[^0-9.-]/g, '');
      const parsed = Number(numericText);
      if (numericText !== '' && Number.isFinite(parsed)) {
        const clamped =
          min !== undefined && max !== undefined
            ? Math.max(min, Math.min(max, Math.round(parsed)))
            : Math.round(parsed);
        const formatted = String(clamped);
        el.textContent = formatted;
        if (formatted !== value) {
          onChange(formatted);
        }
      } else {
        el.textContent = value;
      }
      return;
    }

    if (raw !== value) {
      onChange(raw);
    }
  };

  const isFullWidth = multiline || /\bw-full\b/.test(className);

  if (!suffix) {
    return (
      <span
        ref={ref}
        contentEditable={true}
        suppressContentEditableWarning={true}
        role="textbox"
        aria-label={ariaLabel}
        aria-multiline={multiline || undefined}
        spellCheck={true}
        onBlur={commit}
        onKeyDown={(e) => {
          if (!multiline && e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (ref.current) {
              ref.current.textContent = value;
            }
            e.currentTarget.blur();
          }
        }}
        className={`inline-editable word-editable ${
          isFullWidth ? 'block w-full' : 'inline whitespace-nowrap'
        } ${className}`}
      >
        {value}
      </span>
    );
  }

  return (
    <span className={`whitespace-nowrap ${isFullWidth ? 'block w-full' : 'inline'}`}>
      <span
        ref={ref}
        contentEditable={true}
        suppressContentEditableWarning={true}
        role="textbox"
        aria-label={ariaLabel}
        aria-multiline={multiline || undefined}
        spellCheck={true}
        onBlur={commit}
        onKeyDown={(e) => {
          if (!multiline && e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (ref.current) {
              ref.current.textContent = value;
            }
            e.currentTarget.blur();
          }
        }}
        className={`inline-editable word-editable inline whitespace-nowrap ${className}`}
      >
        {value}
      </span>
      <span
        contentEditable={true}
        suppressContentEditableWarning={true}
        className="word-editable inline whitespace-nowrap"
      >
        {suffix}
      </span>
    </span>
  );
};

interface WordEditableLabelProps {
  children: React.ReactNode;
  className?: string;
  as?: 'span' | 'div' | 'p' | 'h2' | 'h3';
  style?: React.CSSProperties;
  ariaLabel?: string;
}

/**
 * Uncontrolled contentEditable wrapper for any static label, heading, caption, or table header
 * so every single text element on Page 1 and Page 2 is directly editable like Word.
 */
export const WordEditableText: React.FC<WordEditableLabelProps> = ({
  children,
  className = '',
  as = 'span',
  style,
  ariaLabel,
}) => {
  const Tag = as;
  return (
    <Tag
      contentEditable={true}
      suppressContentEditableWarning={true}
      aria-label={ariaLabel}
      style={style}
      className={`word-editable ${className}`}
    >
      {children}
    </Tag>
  );
};
