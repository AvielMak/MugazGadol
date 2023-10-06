var scroller = scrollama();

scroller.setup({
    step: ".step",
    offset: 0.5,
    debug: true
})
.onStepEnter(function(response) {
    // Update the chart based on the current step
    var step = response.element.getAttribute("data-step");
    updateChart(step);
});
