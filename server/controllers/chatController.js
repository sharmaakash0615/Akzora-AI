import Chat from "../models/Chat.js";

// API Controller for creating a new chat

// here we are creating a new chat for the user. We will get the user id from the request object and create a new chat for that user. We will also set the name of the chat to "New Chat" and the userName to the name of the user.

export const createChat = async (req, res) => {
    try {
        const userId = req.user._id;

        const chatData = {
            userId,
            messages: [],
            name: "New Chat",
            userName: req.user.name
        };

        await Chat.create(chatData);

        res.json({
            success: true,
            message: "Chat created successfully"
        });

    } 
    catch (error) {
        res.json({
            success: false,
            message: error.message
        });
    }
}

// API Controller for getting all chats

// Fetch all previous chats of the logged-in user from MongoDB and send them to the frontend.

// This function is used to display the user's recent chat history in the sidebar when they open the application.


export const getChats = async (req, res) => {
    try {
        const userId = req.user._id;

        
        const chats = await Chat.find({ userId })
            .sort({ updatedAt: -1 });

        res.json({
            success: true,
            chats
        });

    } catch (error) {
        res.json({
            success: false,
            message: error.message
        });
    }
};


// API Controller for deleting a chat

export const deleteChat = async (req, res) => {
  try {
    const userId = req.user._id;
    const { chatId } = req.body;

    await Chat.deleteOne({ _id: chatId, userId });

    res.json({ success: true, message: "Chat Deleted" });
  } catch (error) {
    res.json({ success: false, message: error.message });
  }
};