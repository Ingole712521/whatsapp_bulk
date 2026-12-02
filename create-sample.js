const XLSX = require("xlsx");
const path = require("path");

const ROOT = __dirname;
const SAMPLE_FILE = path.join(ROOT, "numbers.xlsx");

function createSample() {
  // Sample data based on existing numbers.txt
  const sampleData = [
    {
      Phone: "917397966719",
      Name: "Contact 1",
      CustomMessage: "",
      VideoFile: "",
      Notes: "From original numbers.txt",
    },
    {
      Phone: "919860290444",
      Name: "Contact 2",
      CustomMessage: "",
      VideoFile: "",
      Notes: "From original numbers.txt",
    },
    {
      Phone: "917350435214",
      Name: "Contact 3",
      CustomMessage: "",
      VideoFile: "",
      Notes: "From original numbers.txt",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Recipients");

  ws["!cols"] = [
    { wch: 18 }, // Phone
    { wch: 20 }, // Name
    { wch: 50 }, // CustomMessage
    { wch: 20 }, // VideoFile
    { wch: 30 }, // Notes
  ];

  XLSX.writeFile(wb, SAMPLE_FILE);
  console.log(`✅ Sample numbers.xlsx created: ${SAMPLE_FILE}`);
  console.log("You can now edit this file with your data and run: npm run send");
}

createSample();