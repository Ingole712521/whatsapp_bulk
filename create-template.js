const XLSX = require("xlsx");
const path = require("path");

const ROOT = __dirname;
const TEMPLATE_FILE = path.join(ROOT, "numbers-template.xlsx");

function createTemplate() {
  // Sample data with full template
  const sampleData = [
    {
      Phone: "919876543210",
      Name: "Rajesh Kumar",
      CustomMessage: "", // Optional: if empty, uses default message.txt
      VideoFile: "", // Optional: if empty, uses default video.mp4
      Notes: "Chairman - Green Valley Society",
    },
    {
      Phone: "919876543211",
      Name: "Priya Sharma",
      CustomMessage: "Hi Priya, here's the video you requested about the redevelopment process.",
      VideoFile: "",
      Notes: "Secretary - Green Valley Society",
    },
    {
      Phone: "919876543212",
      Name: "Amit Patel",
      CustomMessage: "",
      VideoFile: "custom-video.mp4", // Different video for this person
      Notes: "Member - Green Valley Society",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Recipients");

  // Set column widths for readability
  ws["!cols"] = [
    { wch: 18 }, // Phone
    { wch: 20 }, // Name
    { wch: 50 }, // CustomMessage
    { wch: 20 }, // VideoFile
    { wch: 30 }, // Notes
  ];

  XLSX.writeFile(wb, TEMPLATE_FILE);
  console.log(`✅ Template created: ${TEMPLATE_FILE}`);
  console.log("");
  console.log("📋 Columns:");
  console.log("  Phone        - Phone number (required, e.g., 919876543210)");
  console.log("  Name         - Recipient name (optional, for personalization)");
  console.log("  CustomMessage - Custom message for this person (optional)");
  console.log("  VideoFile    - Specific video file for this person (optional)");
  console.log("  Notes        - Your internal notes (ignored by sender)");
  console.log("");
  console.log("📝 Usage:");
  console.log("  1. Fill in your data in the Excel file");
  console.log("  2. Place your video file (e.g., video.mp4) in the project folder");
  console.log("  3. Run: npm run send");
}

createTemplate();