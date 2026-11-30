import mongoose from "mongoose";

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cms", {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4,
    });

    console.log(`MongoDB Connected: ${conn.connection.host}`);

    // Drop legacy conflicting global unique indexes if they exist (safely without touching documents)
    const legacyIndexesToDrop = [
      { collection: 'dentalproceduremasters', index: 'name_1_organizationId_1' },
      { collection: 'products', index: 'barcode_1' },
      { collection: 'products', index: 'sku_1' },
      { collection: 'investigationmasters', index: 'name_1' },
      { collection: 'doctors', index: 'username_1' },
    ];
    for (const { collection: colName, index: idxName } of legacyIndexesToDrop) {
      try {
        const collection = conn.connection.collection(colName);
        const indexes = await collection.indexes();
        if (indexes.some(i => i.name === idxName)) {
          await collection.dropIndex(idxName);
          console.log(`[MongoDB] Successfully dropped legacy conflicting index ${idxName} on ${colName}`);
        }
      } catch (indexErr) {
        // Ignore if collection does not exist yet or index is already removed
      }
    }
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
};

mongoose.connection.on("error", (err) => {
  console.error("MongoDB connection error:", err.message);
});

mongoose.connection.on("disconnected", () => {
  console.log("MongoDB disconnected");
});

export default connectDB;
