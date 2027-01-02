import swaggerJsdoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";

const options = {
    definition: {
        openapi: "3.0.0",
        info: {
            title: "LMS API - Learning Management System",
            version: "1.0.0",
            description: "Comprehensive API documentation for the LMS system including user management, assessments, modules, training, walk-in lead management, shoe sales sync, and login analytics.",
            contact: {
                name: "LMS Development Team",
                email: "support@lms.com"
            }
        },
        servers: [
            {
                url: "https://lms-testenv-v0w5.onrender.com/",
                description: "Test Environment Server",
            },
            {
                url: "http://localhost:7000/",
                description: "Local Development Server"
            }
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    bearerFormat: "JWT",
                    description: "JWT token for authentication"
                },
            },
            schemas: {
                Error: {
                    type: "object",
                    properties: {
                        message: {
                            type: "string",
                            description: "Error message"
                        },
                        status: {
                            type: "string",
                            description: "Error status"
                        }
                    }
                }
            }
        },
        security: [
            {
                bearerAuth: [],
            },
        ],
        tags: [
            {
                name: "Login Analytics",
                description: "User login tracking and analytics APIs"
            },
            {
                name: "User Management",
                description: "User creation, authentication, and management"
            },
            {
                name: "Assessments",
                description: "Assessment creation, assignment, and management"
            },
            {
                name: "Modules",
                description: "Module creation and management"
            },
            {
                name: "Training",
                description: "Training creation, assignment, and progress tracking"
            },
            {
                name: "Admin",
                description: "Administrative functions and settings"
            },
            {
                name: "Employee",
                description: "Employee management and data"
            },
            {
                name: "WhatsApp Integration",
                description: "WhatsApp webhook and Zoho integration APIs"
            },
            {
                name: "Auto Tasks",
                description: "Auto Task Templates — recurring schedules that generate real Task documents automatically"
            },
            {
                name: "Walkin",
                description: "Walk-in lead management API endpoints for Web Dashboard and Mobile App integrations. Supports rental (Booked/Rentout/Return/Cancelled) and shoe sales (Billed/Bill Returned) status tracking via auto-sync cron."
            },
            {
                name: "Walk-In Sync",
                description: "Cron job history for the Walk-In Auto Status Sync. The cron fetches 6 external APIs (GetBookingList, GetRentoutList, GetReturnList, GetDeleteList, GetBilledList, GetBillReturnedList) per branch every run and updates walk-in statuses independently for Rental flow and Shoe Sales flow. Use GET /api/walkin/cron-logs to view run history."
            },
            {
                name: "External Integration",
                description: "Comprehensive data exchange APIs for external companion projects and systems. Exposes deep 360-degree aggregated records on an employee basis (/api/external/employee-overview) and store/branch basis (/api/external/store-overview)."
            },
            {
                name: "Quality Control",
                description: "Quality Control (QC) checklist APIs for the BrynexOne Android/Flutter app. Fetches Pre Check (deliveryDate = date + 3 days) and Post Check (returnedDate = date) bookings from Rootments POS, saves 10-point inspection checklists and remarks in MongoDB, and powers Pending/Completed views and QC reports."
            }
        ]
    },
    apis: ["./routes/*.js", "./server.js"], // Scan route files and server.js for Swagger documentation
};

const swaggerSpec = swaggerJsdoc(options);

const setupSwagger = (app) => {
    app.get("/api-docs.json", (req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.send(swaggerSpec);
    });

    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
        customCss: '.swagger-ui .topbar { display: none }',
        customSiteTitle: "LMS API Documentation",
        customfavIcon: "/favicon.ico",
        swaggerOptions: {
            docExpansion: 'list',
            filter: true,
            showRequestHeaders: true,
            showCommonExtensions: true,
            tagsSorter: 'alpha',
            operationsSorter: 'alpha'
        }
    }));
};

export default setupSwagger;
