import { useEffect, useState } from 'react';
import { EventBus } from '../game/EventBus';

export default function Toast() {
  const [message, setMessage] = useState('');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onToast = (text: string) => {
      setMessage(text);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(''), 1800);
    };
    EventBus.on('toast', onToast);
    return () => {
      clearTimeout(timer);
      EventBus.off('toast', onToast);
    };
  }, []);

  if (!message) return null;
  return <div className="toast">{message}</div>;
}
