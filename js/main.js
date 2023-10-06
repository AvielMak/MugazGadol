// Set up SVG for D3 chart
var svg = d3.select("#chart").append("svg")
    .attr("width", 500)
    .attr("height", 500);

// Load CSV data
d3.csv("data/data.csv")
    .then(function(data) {
        // Parse the dates and convert the values to numbers
        data.forEach(function(d) {
            d.date = d3.timeParse("%Y-%m-%d")(d.date);
            d.value = +d.value;
        });

        // Create a scale for the x axis (dates)
        var x = d3.scaleTime()
            .domain(d3.extent(data, function(d) { return d.date; }))
            .range([0, 500]);

        // Create a scale for the y axis (values)
        var y = d3.scaleLinear()
            .domain([0, d3.max(data, function(d) { return d.value; })])
            .range([500, 0]);

        // Add the bars to the chart
        svg.selectAll(".bar")
            .data(data)
            .enter().append("rect")
            .attr("class", "bar")
            .attr("x", function(d) { return x(d.date); })
            .attr("width", 20)
            .attr("y", function(d) { return y(d.value); })
            .attr("height", function(d) { return 500 - y(d.value); })
            .attr("fill", "green");

        // Add the date labels to the x axis
        svg.selectAll(".date-label")
            .data(data)
            .enter().append("text")
            .attr("class", "date-label")
            .attr("x", function(d) { return x(d.date) + 10; })
            .attr("y", 500)
            .text(function(d) { return d3.timeFormat("%b %d")(d.date); });
    })
    .catch(function(error) {
        console.log("Error loading data:", error);
    });

// Placeholder functions for updating the chart
function updateStep1() {
    console.log("Update for step 1");
}

function updateStep2() {
    console.log("Update for step 2");
}

function updateStep3() {
    console.log("Update for step 3");
}

// Set up Scrollama
var scroller = scrollama();

scroller.setup({
    step: "#scrolly article .step",
    offset: 0.5,
    debug: true
})
.onStepEnter(function(response) {
    // Update the chart based on the current step
    var step = response.element.getAttribute("data-step");
    switch(step) {
        case "1":
            updateStep1();
            break;
        case "2":
            updateStep2();
            break;
        case "3":
            updateStep3();
            break;
    }
});
