document.querySelectorAll("[data-copy]").forEach(function (button) {
  var source = document.getElementById(button.getAttribute("data-copy"));
  if (!source) return;
  button.hidden = false;
  button.setAttribute("aria-live", "polite");
  var timer;
  button.addEventListener("click", function () {
    var done = function (label) {
      button.textContent = label;
      clearTimeout(timer);
      timer = setTimeout(function () { button.textContent = "Copy prompt"; }, 2000);
    };
    var select = function () {
      window.getSelection().selectAllChildren(source);
      done("Selected: press copy");
    };
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(source.textContent).then(function () { done("Copied"); }, select);
  });
});
