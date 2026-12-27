// WebView2 transport for the same request queue and UI as the mobile app.
window.DiaryDesktop = true;
window.HybridWebView = {
  SendRawMessage(message) {
    const i = message.indexOf(":");
    if (message.slice(i+1).startsWith('{"op":"print"')) {
      // Keep the prepared spread in the DOM until the print preview closes.
      window.print();
      window.DiaryNative.receive(Number(message.slice(0,i)), {ok:true});
    } else {
      window.chrome.webview.postMessage(message);
    }
  }
};
window.chrome.webview.addEventListener("message", ({data}) => {
  if (data.id) window.DiaryNative.receive(data.id, data.response);
  else if (data.action === "show") window.Desktop10?.show(data.target);
});
