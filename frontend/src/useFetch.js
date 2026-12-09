import { useCallback, useEffect, useRef, useState } from "react";
import { getJSON } from "./sse.js";

/** Load a URL once on mount; expose loading and error text, plus reload for "Try again". */
export function useFetch(url) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0); // only the latest request may write state
  const load = useCallback(() => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    getJSON(url).then(
      (data) => id === seq.current && setState({ data, error: null, loading: false }),
      (e) => id === seq.current && setState({ data: null, error: e.message, loading: false }),
    );
  }, [url]);
  useEffect(() => { load(); return () => { seq.current++; }; }, [load]);
  return { ...state, reload: load, setData: (data) => setState({ data, error: null, loading: false }) };
}
