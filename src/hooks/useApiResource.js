import { useEffect, useState } from 'react';

export default function useApiResource(loader, refreshKey = 0) {
  const [state, setState] = useState({ data: null, loading: true, error: null, updatedAt: null });
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    loader(controller.signal)
      .then((data) => { if (active) setState({ data, loading: false, error: null, updatedAt: new Date() }); })
      .catch((error) => { if (active && error.name !== 'AbortError') setState({ data: null, loading: false, error, updatedAt: null }); });
    return () => { active = false; controller.abort(); };
  }, [loader, refreshKey]);
  return state;
}
