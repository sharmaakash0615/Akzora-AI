// Text-based AI Chat Message Controller

// api fuction to handle text-based chat messages using Gemini API

import Chat from "../models/Chat.js";
import openai from "../configs/openai.js";
import User from "../models/User.js";
import axios from "axios";
import imagekit from "../configs/imageKit.js";


export const textMessageController = async (req, res) => {
  try {
    const userId = req.user._id;

    Check 
    
    if (req.user.credits < 1) {
      return res.json({
        success: false,
        message: "You don't have enough credits to use this feature"
      });
    }

 const { chatId, prompt } = req.body;

 const chat = await Chat.findOne({ userId, _id: chatId });

    chat.messages.push({
      role: "user",
      content: prompt,
      timestamp: Date.now(),
      isImage: false
    })

   const {choices} = await openai.chat.completions.create({
    model: "gemini-4-hydrogen",
    messages: [
        
        {
            role: "user",
            content:prompt,
        },
    ],
});


  const reply = {
    ...choices[0].message,
     timestamp: Date.now(),
     isImage: false
   };

res.json({ success: true, reply });

chat.messages.push(reply);
await chat.save();

// text generation  we deduct 1 credits from the user
await User.updateOne(
  { _id: userId },
  { $inc: { credits: -1 } }

);

  }
   catch (error) {
     res.json({ success: false, message: error.message });
  }
};

// image genaration


export const imageMessageController = async (req, res) => {
  try {
    const userId = req.user._id;

    // 1. Check user credits
    if (req.user.credits < 2) {
      return res.status(400).json({
        success: false,
        message: "You don't have enough credits"
      });
    }

    // 2. Get request data
    const { prompt, chatId, isPublished } = req.body;

    if (!prompt || !chatId) {
      return res.status(400).json({
        success: false,
        message: "Prompt and chatId are required"
      });
    }

    // 3. Find chat
    const chat = await Chat.findOne({
      userId,
      _id: chatId
    });

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found"
      });
    }

    // 4. Encode prompt
    const encodedPrompt = encodeURIComponent(prompt);

    // 5. Construct ImageKit AI generation URL
    const generatedImageUrl =
      `${process.env.IMAGEKIT_URL_ENDPOINT}/ik-genimg-prompt-${encodedPrompt}/AKzora AI/${Date.now()}.png?tr=w-800,h-800`;

    // 6. Generate image and handle intermediate response
    let aiImageResponse;
    let imageReady = false;

    for (let i = 0; i < 12; i++) {

      aiImageResponse = await axios.get(generatedImageUrl, {
        responseType: "arraybuffer"
      });

      const contentType =
        aiImageResponse.headers["content-type"];

      const isIntermediate =
        aiImageResponse.headers["is-intermediate-response"];

      console.log("Attempt:", i + 1);
      console.log("Status:", aiImageResponse.status);
      console.log("Content-Type:", contentType);
      console.log("Intermediate:", isIntermediate);
      console.log("Image Size:", aiImageResponse.data.byteLength);

      if (contentType?.startsWith("image/")) {
        imageReady = true;
        break;
      }

      if (isIntermediate !== "true") {
        const responseBody = Buffer.from(
          aiImageResponse.data
        ).toString("utf8");

        console.log("ImageKit Response:", responseBody);
        console.log(
          "ImageKit Error:",
          aiImageResponse.headers["ik-error"]
        );

        throw new Error(
          "ImageKit returned an invalid image response"
        );
      }

      await new Promise(resolve => setTimeout(resolve, 5000));
    }

    if (!imageReady) {
      throw new Error("Image generation timed out");
    }

    // 7. Convert image buffer to Base64
    const imageBuffer = Buffer.from(aiImageResponse.data);

    if (imageBuffer.length < 1000) {
      throw new Error("Generated image data is too small");
    }

    const contentType =
      aiImageResponse.headers["content-type"];

    const base64Image =
      `data:${contentType};base64,${imageBuffer.toString("base64")}`;

    console.log("Base64 conversion successful");

    // 8. Upload image to ImageKit Media Library
    const uploadResponse = await imagekit.upload({
      file: base64Image,
      fileName: `${Date.now()}.png`,
      folder: "quickgpt"
    });

    console.log("Uploaded URL:", uploadResponse.url);
    console.log("Uploaded File ID:", uploadResponse.fileId);
    console.log("Uploaded Size:", uploadResponse.size);
    console.log("File Type:", uploadResponse.fileType);

    // 9. Verify uploaded image URL
    const verifyImage = await axios.get(uploadResponse.url, {
      responseType: "arraybuffer"
    });

    const finalContentType =
      verifyImage.headers["content-type"];

    console.log("Final URL Status:", verifyImage.status);
    console.log("Final URL Content-Type:", finalContentType);
    console.log("Final URL Size:", verifyImage.data.byteLength);

    if (!finalContentType?.startsWith("image/")) {
      throw new Error("Uploaded URL is not returning a valid image");
    }

    // 10. Create assistant reply
    const reply = {
      role: "assistant",
      content: uploadResponse.url,
      timestamp: Date.now(),
      isImage: true,
      isPublished: Boolean(isPublished)
    };

    // 11. Save user prompt and assistant reply
    chat.messages.push({
      role: "user",
      content: prompt,
      timestamp: Date.now(),
      isImage: false
    });

    chat.messages.push(reply);

    await chat.save();

    // 12. Deduct 2 credits
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: userId,
        credits: { $gte: 2 }
      },
      {
        $inc: { credits: -2 }
      },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        message: "Insufficient credits"
      });
    }

    // 13. Send response
    return res.json({
      success: true,
      reply,
      credits: updatedUser.credits
    });

  } catch (error) {

    console.log("Image Generation Error:", error.message);

    if (error.response) {
      console.log("Error Status:", error.response.status);

      console.log(
        "Error Response:",
        Buffer.from(error.response.data).toString("utf8")
      );

      console.log(
        "ImageKit Error:",
        error.response.headers["ik-error"]
      );
    }

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


