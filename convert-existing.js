const XLSX = require("xlsx");
const path = require("path");

const ROOT = __dirname;
const INPUT_FILE = path.join(ROOT, "IntersetedList.xlsx");
const OUTPUT_FILE = path.join(ROOT, "numbers.xlsx");

function convertExistingData() {
  if (!require("fs").existsSync(INPUT_FILE)) {
    console.error("❌ Input file not found:", INPUT_FILE);
    process.exit(1);
  }

  const workbook = XLSX.readFile(INPUT_FILE);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json(worksheet);

  console.log(`📊 Read ${jsonData.length} rows from IntersetedList.xlsx`);

  const filtered = jsonData.filter(row => {
    const status = String(row["Status "] || row.Status || "").trim();
    return status.toLowerCase() === "interested";
  });

  console.log(`✅ Found ${filtered.length} interested contacts`);

  const outputData = filtered.map((row, index) => {
    const phoneRaw = row["Col H"] || row["H"] || row.Phone || row.phone;
    const name = String(row["Col B"] || row["B"] || row.Name || row.Society || `Contact ${index + 1}`).trim();
    const comment = String(row["Comment"] || row.Comment || "").trim();
    const ownership = String(row["Ownership"] || row.Ownership || "").trim();

    let phone = String(phoneRaw || "").replace(/[^\d]/g, "");
    if (phone.length === 10) {
      phone = "91" + phone;
    } else if (phone.length === 11 && phone.startsWith("0")) {
      phone = "91" + phone.slice(1);
    }

    // Create a personalized message if there's a comment
    let customMessage = "";
    if (comment) {
      customMessage = `Hi ${name.split(" ")[0]},\n\n${comment}\n\nRegards,\nTeam Castlewise`;
    }

    return {
      Phone: phone,
      Name: name,
      CustomMessage: customMessage,
      VideoFile: "", // Will use default video.mp4
      Notes: `Owner: ${ownership} | ${comment.substring(0, 50)}...`,
    };
  }).filter(row => row.Phone && row.Phone.length >= 11);

  console.log(`📱 Valid phone numbers: ${outputData.length}`);

  const ws = XLSX.utils.json_to_sheet(outputData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Recipients");

  ws["!cols"] = [
    { wch: 18 }, // Phone
    { wch: 40 }, // Name
    { wch: 60 }, // CustomMessage
    { wch: 20 }, // VideoFile
    { wch: 50 }, // Notes
  ];

  XLSX.writeFile(wb, OUTPUT_FILE);
  console.log(`✅ Created ${OUTPUT_FILE} with ${outputData.length} contacts`);

  // Show first few
  console.log("\n📋 First 5 contacts:");
  outputData.slice(0, 5).forEach((row, i) => {
    console.log(`  ${i + 1}. ${row.Phone} - ${row.Name.substring(0, 30)}`);
  });
}

convertExistingData();