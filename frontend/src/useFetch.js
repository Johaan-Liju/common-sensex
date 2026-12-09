import { useCallback, useEffect, useState } from "react";
import { getJSON } from "./sse.js";

/** Load a URL once on mount; expose loading and error text, plus reload for "Try again". */
export function useFetch(url) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    getJSON(url).then(
      (data) => setState({ data, error: null, loading: false }),
      (e) => setState({ data: null, error: e.message, loading: false }),
    );
  }, [url]);
  useEffect(load, [load]);
  return { ...state, reload: load, setData: (data) => setState({ data, error: null, loading: false }) };
}
