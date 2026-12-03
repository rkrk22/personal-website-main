import { Suspense, lazy, useEffect, useState } from "react";
import { Experience } from "./Experience";
import { initialScene } from "./scene";

/* The editor only exists in local development (`npm run dev`), like the site's
 * other editors. In a production build this branch is removed entirely. */
const Editor = import.meta.env.DEV ? lazy(() => import("./Editor")) : null;

export function App() {
  const [editing, setEditing] = useState(() => !!Editor && location.hash === "#editor");
  useEffect(() => {
    if (!Editor) return;
    const sync = () => setEditing(location.hash === "#editor");
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  if (Editor && editing)
    return (
      <Suspense fallback={null}>
        <Editor
          onExit={() => {
            // reload so the page reads the envelope file the editor just saved
            history.replaceState(null, "", location.pathname);
            location.reload();
          }}
        />
      </Suspense>
    );
  return (
    <Experience
      scene={initialScene}
      onEdit={Editor ? () => (location.hash = "editor") : undefined}
    />
  );
}
