document.querySelectorAll("[data-copy]").forEach(function (button) {
  var source = document.getElementById(button.getAttribute("data-copy"));
  if (!source) return;
  button.hidden = false;
  button.setAttribute("aria-live", "polite");
  var label = button.textContent;
  var timer;
  button.addEventListener("click", function () {
    var done = function (message) {
      button.textContent = message;
      clearTimeout(timer);
      timer = setTimeout(function () { button.textContent = label; }, 2000);
    };
    var select = function () {
      source.hidden = false;
      source.style.display = "block";
      window.getSelection().selectAllChildren(source);
      done("Selected: press copy");
    };
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(source.textContent).then(function () { done("Copied"); }, select);
  });
});
