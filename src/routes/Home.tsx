import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  createStory,
  deleteStory,
  exportStory,
  importStoryFile,
  listStories,
  saveStory,
} from "@/editor/lib/store";
import type { Story } from "@/editor/lib/types";
import { GROUPS, type GroupId } from "@/editor/lib/birthdays";
import ConfirmDialog from "@/editor/components/ConfirmDialog";
import NewStoryDialog from "@/editor/components/NewStoryDialog";

const GAME_COLUMNS: GroupId[] = ["ournotes", "bandori"];

export default function Home() {
  const [stories, setStories] = useState<Story[]>([]);
  const [toDelete, setToDelete] = useState<Story | null>(null);
  const [picking, setPicking] = useState(false);
  const navigate = useNavigate();

  const refresh = () => listStories().then(setStories);
  useEffect(() => {
    refresh();
  }, []);

  async function onNew(game: GroupId) {
    const s = createStory(game);
    await saveStory(s);
    navigate(`/story/${s.id}/info`);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#383838] text-neutral-200">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <h1 className="text-2xl font-semibold">Story Editor</h1>
          <nav aria-label="Main navigation" className="flex flex-wrap gap-3">
            <button className="btn" onClick={() => setPicking(true)}>
              New story
            </button>
            <label className="btn">
              Import
              <input
                type="file"
                accept=".json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      await importStoryFile(f);
                      refresh();
                    } catch {
                      alert("That file is not a valid story.");
                    }
                  }
                  e.target.value = "";
                }}
              />
            </label>
            <Link className="btn" to="/birthdays">
              Birthdays
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 p-6">
        <div className="grid gap-6 md:grid-cols-2">
          {GAME_COLUMNS.map((game) => {
            const gameStories = stories.filter((story) => story.game === game);
            return (
              <section key={game} className="min-w-0 rounded-lg border border-white/10 p-4">
                <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                  <span
                    className="h-3 w-3 shrink-0 rounded-sm"
                    style={{ background: GROUPS[game].color }}
                  />
                  {GROUPS[game].label}
                </h2>
                {gameStories.length === 0 ? (
                  <p className="text-sm text-neutral-400">No stories yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {gameStories.map((s) => (
                      <li key={s.id} className="rounded border border-white/10 p-3">
                        <div className="min-w-0 break-words">
                          {s.title || "Untitled story"}
                          {s.publishedAt && (
                            <span className="ml-2 text-xs text-green-400">completed</span>
                          )}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link className="btn" to={`/story/${s.id}/edit`}>
                            Edit
                          </Link>
                          {s.publishedAt && (
                            <Link className="btn" to={`/story/${s.id}/view`}>
                              View
                            </Link>
                          )}
                          <button className="btn" onClick={() => exportStory(s)}>
                            Export
                          </button>
                          <button className="btn btn-danger" onClick={() => setToDelete(s)}>
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-white/10 text-sm text-neutral-400">
        <div className="mx-auto max-w-6xl space-y-2 px-6 py-5">
          <p>Unofficial fan project · Not affiliated with Bushiroad.</p>
          <p>
            © 2026 Saaya&apos;s Bakery (editor contributions) · Code licensed under{" "}
            <a
              className="underline hover:text-neutral-200"
              href="https://github.com/d4xaris/saayas-bakery-sv/blob/main/LICENSE"
            >
              AGPL-3.0
            </a>{" "}
            ·{" "}
            <a
              className="underline hover:text-neutral-200"
              href="https://github.com/d4xaris/saayas-bakery-sv"
            >
              Source code
            </a>{" "}
            · Based on{" "}
            <a
              className="underline hover:text-neutral-200"
              href="https://github.com/StarMoe-org/moenotes"
            >
              MoeNotes by StarMoe
            </a>.
          </p>
          <p>
            Game stories, artwork, audio, characters and other game assets belong to Bushiroad /
            Craft Egg / Ishimori and other respective rights holders. They are not covered by the
            code license.
          </p>
        </div>
      </footer>

      {picking && (
        <NewStoryDialog
          onPick={(game) => {
            setPicking(false);
            onNew(game);
          }}
          onCancel={() => setPicking(false)}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete story?"
          message={`"${toDelete.title || "Untitled story"}" will be removed from this browser. Export it first if you want a backup.`}
          onConfirm={async () => {
            await deleteStory(toDelete.id);
            setToDelete(null);
            refresh();
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
