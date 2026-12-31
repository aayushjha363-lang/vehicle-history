const express = require("express");
const cors = require("cors");
require("dotenv").config();

const vehicleRoutes = require("./routes/vehicleRoutes");

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api", vehicleRoutes);

app.get("/", (req, res) => {
  res.send("Vehicle History Blockchain API is running");
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
