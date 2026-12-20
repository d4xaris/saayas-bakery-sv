import { Link, NavLink, Outlet, useParams } from "react-router";

const tabs = ["info", "edit", "preview", "save"];

export default function StoryLayout() {
  const { id } = useParams();
  return (
    <div className="min-h-screen bg-[#383838] text-neutral-200">
      <div className="mx-auto max-w-5xl min-w-0 px-4 py-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Link className="btn" to="/">← Home</Link>
          <h1 className="text-2xl font-semibold">Story editor</h1>
        </div>
        <nav aria-label="Story sections" className="-mx-4 mb-6 overflow-x-auto border-b border-white/15 px-4 sm:mx-0 sm:px-0">
          <div className="flex w-max min-w-full gap-4 sm:justify-center sm:gap-6">
            {tabs.map((t) => (
              <NavLink key={t} to={`/story/${id}/${t}`}
                className={({ isActive }) =>
                  `shrink-0 border-b-2 px-2 py-2 capitalize ${isActive ? "border-blue-500 text-blue-400" : "border-transparent"}`}>
                {t}
              </NavLink>
            ))}
          </div>
        </nav>
        <Outlet />
      </div>
    </div>
  );
}
