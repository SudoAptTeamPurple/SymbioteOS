const input = document.querySelector("#address"), message = document.querySelector("#message"), button = document.querySelector("button");
const connect = async () => {
  button.disabled = true;
  button.textContent = "Connecting";
  message.textContent = "";
  const error = await ocelli.connect(input.value);
  if (!error) return; // the window moves on to the photos
  message.textContent = error;
  button.disabled = false;
  button.textContent = "Connect";
};
document.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); connect(); });
ocelli.state().then(({ name, server, error }) => {
  document.title = name;
  document.querySelector("#logo").alt = name;
  if (server) input.value = server;
  if (error) message.textContent = error;
});
