import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { GlassButton, useDialogFocus } from './glass.jsx';

export const FEEDBACK_URL = 'https://github.com/jgd710-dev/KOKORA/issues';

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  useDialogFocus(open, () => setOpen(false));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_URL);
      setCopied('已复制反馈地址');
    } catch {
      setCopied('复制失败，请手动打开 GitHub Issues');
    }
  };
  return (
    <>
      <GlassButton className="header-control hub-feedback-launch" aria-haspopup="dialog" onClick={() => { setCopied(''); setOpen(true); }}>
        故障反馈
      </GlassButton>
      {open && createPortal(
        <div className="hub-modal-backdrop hub-feedback-backdrop" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
          <section className="hub-dialog hub-feedback-dialog" role="dialog" aria-modal="true" aria-label="故障反馈">
            <p>欢迎通过 GitHub Issues 提交问题或建议：</p>
            <p className="hub-feedback-mail"><strong>{FEEDBACK_URL}</strong></p>
            <div className="hub-feedback-actions">
              <GlassButton className="secondary-button" onClick={copy}>复制链接</GlassButton>
              <GlassButton className="primary-button" onClick={() => setOpen(false)}>关闭</GlassButton>
            </div>
            <small role="status" aria-live="polite">{copied}</small>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}
