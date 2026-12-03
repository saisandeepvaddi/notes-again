const EXTENSION_DOWNLOAD_URL = "https://github.com/saisandeepvaddi/notes-again/releases";

export function ExtensionInstall() {
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground">
      <p>
        Don't have the extension yet? Download the zip for your browser from the{" "}
        <a href={EXTENSION_DOWNLOAD_URL} target="_blank" rel="noreferrer" className="underline">
          releases page
        </a>{" "}
        and load it in developer mode.
      </p>
      <ul className="list-disc pl-4">
        <li>
          Chrome, Edge, Brave: unzip it, open <code className="font-mono">chrome://extensions</code>
          , turn on Developer mode, choose Load unpacked and pick the folder. Keep the folder.
        </li>
        <li>
          Firefox 140 or later: open <code className="font-mono">about:debugging</code>, This
          Firefox, Load Temporary Add-on, and pick the zip. Firefox removes it when it restarts.
        </li>
      </ul>
    </div>
  );
}
