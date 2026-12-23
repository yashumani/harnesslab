const COPILOT_URL = new URL('./copilot/', import.meta.url);

// The no-build planner can be served on its own. Only offer the optional
// workspace when its entry point is part of this static deployment.
class HarnessLabCopilotLauncher extends HTMLElement {
  async connectedCallback() {
    this.hidden = true;
    try {
      const response = await fetch(new URL('index.html', COPILOT_URL), {
        method: 'HEAD',
        mode: 'same-origin',
        redirect: 'error'
      });
      if (!response.ok || !this.isConnected) return;
    } catch {
      return;
    }

    const link = document.createElement('a');
    link.className = 'ghost-cta harnesslab-copilotkit-launcher';
    link.href = COPILOT_URL.href;
    link.textContent = 'HarnessLab Copilot';
    this.replaceChildren(link);
    this.hidden = false;
  }
}

customElements.define('harnesslab-copilotkit-launcher', HarnessLabCopilotLauncher);
