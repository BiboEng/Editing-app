/** The frame of every page that is not the chat. */
export function Page({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[860px] px-4 pt-20 pb-16 sm:px-8 md:pt-14">
      <h1 className="text-[30px] font-semibold">{title}</h1>
      {intro && <p className="mt-1.5 max-w-[60ch] text-slate">{intro}</p>}
      <div className="mt-8">{children}</div>
    </div>
  );
}
